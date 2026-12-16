-- BoUdy Academy · round 30 (Dec 16): the admin team sees no money, asks for bonuses or deductions,
-- and can give tasks to team members. Safe to run more than once.

-- ---------------------------------------------------------------- 1) money is the admin's alone
-- The admin team (role "manager") read these through the general "mgr_read" rule. Not any more.
drop policy if exists mgr_read on public.pay_ledger;
drop policy if exists mgr_read on public.assistant_pay_rules;
drop policy if exists mgr_read on public.payments;
drop policy if exists mgr_read on public.student_course_payments;
drop policy if exists mgr_read on public.staff_permissions;   -- holds each member's price per session
drop policy if exists mgr_read on public.team_contacts;       -- the admin's own office phone list
drop policy if exists mgr_read on public.admin_alerts;

-- pay lines: the admin, or the person's own lines
drop policy if exists pl_read on public.pay_ledger;
create policy pl_read on public.pay_ledger for select to authenticated using (public.is_admin() or staff_id = auth.uid());
-- the session price and the late / no-reply amounts: the admin and the people they apply to
drop policy if exists apr_read on public.assistant_pay_rules;
create policy apr_read on public.assistant_pay_rules for select to authenticated using (public.is_staff());
-- promo codes and who got which code: the admin only
drop policy if exists pc_read on public.promo_codes;
create policy pc_read on public.promo_codes for select to authenticated using (public.is_admin());
drop policy if exists po_read on public.promo_offers;
create policy po_read on public.promo_offers for select to authenticated using (public.is_admin());
-- requests to the admin: the admin sees all, an admin-team member only their own (older ones may hold fees)
drop policy if exists cr_read on public.change_requests;
create policy cr_read on public.change_requests for select to authenticated using (public.is_admin() or requested_by = auth.uid());

-- a balance: the person's own, or the admin
create or replace function public.staff_balance(p_staff uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when kind in ('session','bonus') then amount else -amount end), 0)
  from public.pay_ledger where staff_id = p_staff
    and (auth.uid() is null or p_staff = auth.uid() or public.is_admin())
$$;
-- the price per session is read only inside the database (closing a session, earnings)
revoke execute on function public.staff_session_price(uuid) from public, anon, authenticated;
grant execute on function public.staff_session_price(uuid) to service_role;

-- earnings of one person: the person, or the admin
create or replace function public.assistant_earnings(p_staff uuid, p_from timestamptz, p_to timestamptz)
returns table (price numeric, sessions bigint, sessions_total numeric, late bigint, late_total numeric, noreply bigint, noreply_total numeric,
  bonuses numeric, deductions numeric, net numeric, minutes bigint, answered bigint, avg_response_sec int, late_replies bigint,
  balance numeric, total_earned numeric, total_paid numeric, payouts bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not (p_staff = auth.uid() or public.is_admin()) then return; end if;
  return query
  with l as (select * from public.pay_ledger x where x.staff_id = p_staff),
  p as (select * from l where l.created_at >= p_from and l.created_at < p_to),
  w as (select * from public.chat_waits y where y.answered_by = p_staff and y.answered_at >= p_from and y.answered_at < p_to)
  select public.staff_session_price(p_staff),
    (select count(*) from p where kind = 'session'), (select coalesce(sum(amount), 0) from p where kind = 'session'),
    (select count(*) from p where kind = 'late'), (select coalesce(sum(amount), 0) from p where kind = 'late'),
    (select count(*) from p where kind = 'noreply'), (select coalesce(sum(amount), 0) from p where kind = 'noreply'),
    (select coalesce(sum(amount), 0) from p where kind = 'bonus'), (select coalesce(sum(amount), 0) from p where kind = 'deduction'),
    (select coalesce(sum(case when kind in ('session','bonus') then amount when kind = 'payout' then 0 else -amount end), 0) from p),
    (select coalesce(sum(t.minutes), 0) from public.staff_activity t where t.staff_id = p_staff
       and t.day >= (p_from at time zone 'Africa/Cairo')::date and t.day <= (p_to at time zone 'Africa/Cairo')::date)::bigint,
    (select count(*) from w), (select avg(response_sec)::int from w), (select count(*) from w where w.late),
    public.staff_balance(p_staff),
    (select coalesce(sum(case when kind in ('session','bonus') then amount when kind = 'payout' then 0 else -amount end), 0) from l),
    (select coalesce(sum(amount), 0) from l where kind = 'payout'),
    (select count(*) from l where kind = 'payout');
end $$;

-- what extra jobs each scientific team member has (no money), for the Team page of the admin and the admin team
create or replace function public.team_jobs()
returns table (staff_id uuid, can_upload_pdf boolean, can_grade boolean, can_upload_video boolean)
language sql stable security definer set search_path = public as $$
  select sp.staff_id, sp.can_upload_pdf, sp.can_grade, sp.can_upload_video
  from public.staff_permissions sp where public.is_admin() or public.is_manager()
$$;
revoke all on function public.team_jobs() from public, anon;
grant execute on function public.team_jobs() to authenticated, service_role;

-- ---------------------------------------------------------------- 2) alerts for the admin (home page + phone)
alter table public.admin_alerts add column if not exists url text;
alter table public.admin_alerts add column if not exists ref_id uuid;
alter table public.admin_alerts drop constraint if exists admin_alerts_kind_check;
alter table public.admin_alerts add constraint admin_alerts_kind_check check (kind in ('new_device','device_limit','team_task','pay_request'));
alter table public.admin_alerts drop constraint if exists admin_alerts_url_check;
alter table public.admin_alerts add constraint admin_alerts_url_check check (url is null or (url ~ '^/staff/[A-Za-z0-9/?=&_-]*$' and char_length(url) <= 200));
-- the admin team still sees device alerts about students, nothing else
drop policy if exists al_mgr_read on public.admin_alerts;
create policy al_mgr_read on public.admin_alerts for select to authenticated
  using (public.is_manager() and kind in ('new_device','device_limit'));

-- ---------------------------------------------------------------- 3) bonus / deduction requests from the admin team
create table if not exists public.pay_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('bonus','deduction')),
  staff_id uuid not null references public.profiles(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0 and amount <= 100000),
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  requested_by uuid references public.profiles(id) on delete set null default auth.uid(),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  final_amount numeric(10,2) check (final_amount is null or (final_amount > 0 and final_amount <= 100000)),
  admin_note text check (admin_note is null or char_length(admin_note) <= 500),
  ledger_id uuid,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists pay_requests_status on public.pay_requests (status, created_at desc);
create index if not exists pay_requests_by on public.pay_requests (requested_by, created_at desc);
alter table public.pay_requests enable row level security;
-- only the admin reads the table; the admin team reads its own requests through my_pay_requests()
drop policy if exists prq_admin on public.pay_requests;
create policy prq_admin on public.pay_requests for select to authenticated using (public.is_admin());
revoke all on public.pay_requests from anon, authenticated;
grant select on public.pay_requests to authenticated;
grant all on public.pay_requests to service_role;

-- may the signed-in admin-team member ask about / give a task to this person?
-- scientific team or admin team, active, not themselves, and real with real (test with test)
create or replace function public.manager_can_target(p_staff uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_manager() and p_staff is distinct from auth.uid()
    and exists (select 1 from public.profiles a, public.profiles me
                where a.id = p_staff and me.id = auth.uid() and a.role in ('assistant','manager')
                  and not a.blocked and a.removed_at is null and a.is_test = me.is_test)
$$;
revoke all on function public.manager_can_target(uuid) from public, anon;
grant execute on function public.manager_can_target(uuid) to authenticated, service_role;

-- the admin team sends a request; the admin gets an alert
create or replace function public.request_pay_change(p_staff uuid, p_kind text, p_amount numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; r text := left(btrim(coalesce(p_reason, '')), 300); who text; me text;
begin
  if not public.is_manager() then raise exception 'not allowed'; end if;
  if p_kind not in ('bonus','deduction') then raise exception 'bad kind'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000 then raise exception 'bad amount'; end if;
  if char_length(r) < 3 then raise exception 'reason needed'; end if;
  if not public.manager_can_target(p_staff) then raise exception 'not a member'; end if;
  if (select count(*) from public.pay_requests where requested_by = auth.uid() and status = 'pending') >= 30 then
    raise exception 'too many';
  end if;
  insert into public.pay_requests (kind, staff_id, amount, reason, requested_by)
    values (p_kind, p_staff, round(p_amount, 2), r, auth.uid()) returning id into rid;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = p_staff;
  select coalesce(nullif(full_name, ''), email) into me from public.profiles where id = auth.uid();
  insert into public.admin_alerts (kind, message, url, ref_id)
    values ('pay_request', left(format('%s: %s %s ج.م لـ %s', me, case when p_kind = 'bonus' then 'طلب بونص' else 'طلب خصم' end,
            rtrim(rtrim(round(p_amount, 2)::text, '0'), '.'), who), 300), '/staff/pay-requests', rid);
  return rid;
end $$;
revoke all on function public.request_pay_change(uuid, text, numeric, text) from public, anon;
grant execute on function public.request_pay_change(uuid, text, numeric, text) to authenticated, service_role;

-- the admin team takes back a request that is still waiting
create or replace function public.withdraw_pay_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare gone uuid;
begin
  if not public.is_manager() then raise exception 'not allowed'; end if;
  delete from public.pay_requests where id = p_id and requested_by = auth.uid() and status = 'pending' returning id into gone;
  if gone is not null then delete from public.admin_alerts where kind = 'pay_request' and ref_id = gone; end if;
end $$;
revoke all on function public.withdraw_pay_request(uuid) from public, anon;
grant execute on function public.withdraw_pay_request(uuid) to authenticated, service_role;

-- the admin team's own requests: who, what, why and where it stands (never anyone's balance)
create or replace function public.my_pay_requests()
returns table (id uuid, kind text, staff_name text, staff_code text, amount numeric, reason text, status text,
  admin_note text, created_at timestamptz, decided_at timestamptz)
language sql stable security definer set search_path = public as $$
  select q.id, q.kind, coalesce(nullif(p.full_name, ''), p.email), p.student_code, q.amount, q.reason, q.status,
    q.admin_note, q.created_at, q.decided_at
  from public.pay_requests q left join public.profiles p on p.id = q.staff_id
  where q.requested_by = auth.uid() and public.is_manager()
  order by q.created_at desc limit 100
$$;
revoke all on function public.my_pay_requests() from public, anon;
grant execute on function public.my_pay_requests() to authenticated, service_role;

-- the admin approves (the amount can be changed first) or declines with an optional note.
-- Only an approval writes the bonus or deduction into the member's pay, with the reason.
create or replace function public.decide_pay_request(p_id uuid, p_ok boolean, p_amount numeric default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare q record; a numeric; lid uuid; n text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into q from public.pay_requests where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if q.status <> 'pending' then raise exception 'already decided'; end if;
  if p_ok then
    a := round(coalesce(p_amount, q.amount), 2);
    if a <= 0 or a > 100000 then raise exception 'bad amount'; end if;
    insert into public.pay_ledger (staff_id, kind, amount, note, created_by)
      values (q.staff_id, q.kind, a, left(q.reason, 300), auth.uid()) returning id into lid;
    update public.pay_requests set status = 'approved', final_amount = a, ledger_id = lid, admin_note = n,
      decided_by = auth.uid(), decided_at = now() where id = p_id;
  else
    update public.pay_requests set status = 'rejected', admin_note = n, decided_by = auth.uid(), decided_at = now() where id = p_id;
  end if;
  update public.admin_alerts set seen = true where kind = 'pay_request' and ref_id = p_id;
end $$;
revoke all on function public.decide_pay_request(uuid, boolean, numeric, text) from public, anon;
grant execute on function public.decide_pay_request(uuid, boolean, numeric, text) to authenticated, service_role;

-- ---------------------------------------------------------------- 4) tasks from the admin team (no money)
drop policy if exists st_mgr_read on public.staff_tasks;
drop policy if exists st_mgr_ins on public.staff_tasks;
drop policy if exists st_mgr_del on public.staff_tasks;
create policy st_mgr_read on public.staff_tasks for select to authenticated
  using (created_by = auth.uid() and public.is_manager());
create policy st_mgr_ins on public.staff_tasks for insert to authenticated
  with check (created_by = auth.uid() and public.manager_can_target(assignee) and amount = 0 and not amount_pending
    and grant_kind is null and lesson_field is null and status = 'open' and ledger_id is null);
create policy st_mgr_del on public.staff_tasks for delete to authenticated
  using (created_by = auth.uid() and public.is_manager() and status in ('open','returned'));

-- every task the admin team gives shows on the admin's home page
create or replace function public.staff_task_alert() returns trigger
language plpgsql security definer set search_path = public as $$
declare me text; who text;
begin
  if not exists (select 1 from public.profiles where id = new.created_by and role = 'manager') then return new; end if;
  select coalesce(nullif(full_name, ''), email) into me from public.profiles where id = new.created_by;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = new.assignee;
  insert into public.admin_alerts (kind, message, url, ref_id)
    values ('team_task', left(format('%s أسند مهمة إلى %s: %s', me, who, new.title), 300), '/staff/work?who=' || new.assignee, new.id);
  return new;
end $$;
drop trigger if exists staff_task_alert on public.staff_tasks;
create trigger staff_task_alert after insert on public.staff_tasks for each row execute function public.staff_task_alert();

-- the admin reviews every task; a teacher or an admin-team member reviews the tasks they gave (they carry no money)
create or replace function public.task_review(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; paid boolean; n text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  select * into r from public.staff_tasks where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if not (public.is_admin() or (r.created_by = auth.uid() and (public.is_teacher() or public.is_manager()) and r.amount = 0 and r.ledger_id is null)) then
    raise exception 'not allowed';
  end if;
  if r.status not in ('done','approved') then raise exception 'not done'; end if;
  if p_ok then
    if r.amount_pending then raise exception 'amount first'; end if;
    update public.staff_tasks set status = 'approved', review_note = n, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
    return;
  end if;
  if r.ledger_id is not null then
    select exists (select 1 from public.pay_ledger x where x.staff_id = r.assignee and x.kind = 'payout'
      and x.created_at >= (select y.created_at from public.pay_ledger y where y.id = r.ledger_id)) into paid;
    if coalesce(paid, false) then
      insert into public.pay_ledger (staff_id, kind, amount, note, task_id)
        values (r.assignee, 'deduction', r.amount, left('Task sent back · ' || r.title, 300), r.id);
    else
      delete from public.pay_ledger where id = r.ledger_id;
    end if;
  end if;
  update public.staff_tasks set status = 'returned', ledger_id = null, done_at = null, late = null,
    review_note = n, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
end $$;
revoke all on function public.task_review(uuid, boolean, text) from public, anon;
grant execute on function public.task_review(uuid, boolean, text) to authenticated, service_role;


-- ================================================================ 5. the game (BoUdy Quest)
-- New switches in one row of settings (the admin edits them on «إعدادات اللعبة»):
--   quest_on: the game is open; quest_free_on: free play for students without a course or a pass;
--   quest_free_max: free games per student (0 = no limit); quest_facts_on: the academy facts at the doors;
--   duels_all_on: duels for the whole academy (each course still needs its own switch).
alter table public.fun_settings add column if not exists quest_on boolean not null default true;
alter table public.fun_settings add column if not exists quest_free_on boolean not null default true;
alter table public.fun_settings add column if not exists quest_free_max int not null default 0;
alter table public.fun_settings add column if not exists quest_facts_on boolean not null default true;
alter table public.fun_settings add column if not exists duels_all_on boolean not null default true;
alter table public.fun_settings add column if not exists quest_facts_seeded boolean not null default false;
alter table public.fun_settings drop constraint if exists fun_settings_r30_check;
alter table public.fun_settings add constraint fun_settings_r30_check check (quest_free_max between 0 and 100);

-- the academy facts shown in the free game, seeded once (Arabic || English). The admin can change or remove them.
update public.fun_settings set quest_pitch = concat_ws(E'\n',
  'بنشرح المنهج كله خطوة بخطوة، عشان مفيش حاجة في الامتحان تبقى بره اللي اتشرح لك. || We explain the whole course step by step, so nothing in the exam is outside what we taught you.',
  'هتفهم وتستمتع: كل درس مشروح بأسلوب بسيط ومن غير حفظ ممل. || You will understand and enjoy it: every lesson is explained simply, without boring memorizing.',
  'تتفرج على الحصة في الوقت اللي يناسبك، وتحل أسئلة على كل درس عشان تتأكد إنك فهمت. || Watch the lesson when it suits you, and answer questions on every lesson to check that you understood.',
  'عندك سؤال؟ ابعته في الرسائل والتيم العلمي يرد عليك. || Have a question? Send it in the messages and the scientific team answers you.',
  'امتحانات قصيرة بعد الدروس تعرّفك مستواك أول بأول. || Short exams after the lessons show you where you stand as you go.',
  'ملفات كل درس جوه الموقع، تذاكر منها في أي وقت. || The files of every lesson are on the site, so you can study from them any time.',
  'في الكورس بتكسب 🔥 استريكات من المشاهدة والواجبات والأسئلة، وتبدلها بجوائز. || In a course you earn 🔥 streaks for watching, homework and questions, and swap them for prizes.',
  'المشتركين في السحب بيجاوبوا عند الأبواب ويطلعوا في الترتيب، والجايزة لأعلى طالب. || Draw players answer at the doors and climb the ranking, and the prize goes to the top student.'),
  quest_facts_seeded = true
where id and not quest_facts_seeded and coalesce(btrim(quest_pitch), '') = '';
update public.fun_settings set quest_facts_seeded = true where id and not quest_facts_seeded;

-- the game switch closes every world
create or replace function public.quest_world_ok(p_world uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select f.quest_on from public.fun_settings f where f.id), true) and coalesce((
    select not coalesce((select u.fun_off from public.universities u where u.id = p.university_id), false)
      and (p_world = public.quest_academy()
        or (exists (select 1 from public.subjects s where s.id = p_world and s.published
              and s.university_id = p.university_id
              and (s.faculty is null or p.faculty is null or s.faculty = p.faculty)
              and (s.level is null or p.study_year is null or s.level = p.study_year))
            and public.has_subject_access(p.id, p_world)))
    from public.profiles p
    where p.id = auth.uid() and p.role = 'student' and not p.blocked and coalesce(p.approval, 'approved') = 'approved'), false)
$$;

-- may this student start a free game now? (no course and no pass; the switch is on; under the limit, 0 = no limit)
create or replace function public.quest_free_ok(p_runs int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select f.quest_free_on and (f.quest_free_max = 0 or coalesce(p_runs, 0) < f.quest_free_max)
                   from public.fun_settings f where f.id), true)
$$;
revoke execute on function public.quest_free_ok(int) from public, anon, authenticated;
grant execute on function public.quest_free_ok(int) to service_role;

-- the worlds: mode 'play' (course or approved pass), 'free' (a free game can start or is going on), 'used' (none left)
create or replace function public.quest_worlds()
returns table (world uuid, name text, questions bigint, best int, runs int, best_score int, level int, score int, mode text, pass text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare mem boolean;
begin
  if not public.quest_world_ok(public.quest_academy()) then return; end if;
  mem := public.quest_member();
  return query
  select w.id, w.name, (select count(*) from public.quest_pool(w.id)), coalesce(st.best, 0), coalesce(st.runs, 0),
    coalesce(st.best_score, 0), coalesce(st.level, 1), coalesce(st.score, 0),
    case when mem then 'play'
         when coalesce(st.in_run and st.trial, false) or public.quest_free_ok(coalesce(st.free_runs, 0)) then 'free'
         else 'used' end,
    case when public.quest_course_member() then 'course'
         when public.quest_pass_ok(auth.uid()) then 'approved'
         when exists (select 1 from public.quest_passes q where q.student_id = auth.uid() and q.status = 'pending') then 'pending'
         else null end
  from (select public.quest_academy() id, null::text name, 0 o
        union all
        select s.id, s.name, 1 from public.subjects s
        where public.quest_world_ok(s.id) and exists (select 1 from public.quest_questions q where q.subject_id = s.id and q.active)) w
  left join public.quest_state st on st.student_id = auth.uid() and st.world = w.id
  order by w.o, w.name;
end $$;

-- start: a free game may be played again and again (unless the admin set a limit). It never counts:
-- no questions, no score, no streaks, no ranking, and it always starts at level 1.
create or replace function public.quest_begin(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; mem boolean := public.quest_member(); lives int := coalesce((select trial_lives from public.fun_settings where id), 3);
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  insert into public.quest_state (student_id, world) values (auth.uid(), p_world) on conflict do nothing;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not mem then
    if st.in_run and st.trial then
      update public.quest_state set level_started_at = now(), doors = 0, question_id = null, deadline = null, updated_at = now()
        where student_id = auth.uid() and world = p_world returning * into st;
    else
      if p_world <> public.quest_academy() or not public.quest_free_ok(st.free_runs) then raise exception 'trial used'; end if;
      update public.quest_state set in_run = true, trial = true, trial_lives = lives, level = 1, level_started_at = now(), doors = 0,
          question_id = null, deadline = null, score = 0, level_score = 0, free_runs = least(free_runs + 1, 1000000), updated_at = now()
        where student_id = auth.uid() and world = p_world
        returning * into st;
    end if;
  else
    -- a free game left open ends here (quest_end puts it back to level 1), so the real game starts clean
    perform public.quest_end(p_world);
    update public.quest_state set in_run = true, trial = false, level_started_at = now(), doors = 0, question_id = null,
        deadline = null, level_score = score, runs = runs + 1, updated_at = now()
      where student_id = auth.uid() and world = p_world
      returning * into st;
  end if;
  return jsonb_build_object('level', st.level, 'best', st.best, 'best_score', st.best_score, 'score', st.score,
    'runs', st.runs, 'losses', st.losses, 'trial', st.trial, 'lives', case when st.trial then st.trial_lives else null end,
    'questions', case when st.trial then 0 else (select count(*) from public.quest_pool(p_world)) end,
    'levels', public.quest_made(p_world),
    'per', coalesce((select quest_streaks from public.subjects where id = p_world), (select quest_points from public.fun_settings where id)));
end $$;

-- duels: the academy switch comes first, then the course's own switch
create or replace function public.duel_student_ok(p_subject uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select f.duels_all_on from public.fun_settings f where f.id), true)
    and coalesce((select s.duels_on from public.subjects s where s.id = p_subject), false)
    and exists (select 1 from public.profiles p where p.id = p_student and p.role = 'student' and not p.blocked
                and coalesce(p.approval, 'approved') = 'approved' and not p.late_hold)
    and coalesce((select o.state in ('open','all') from public.access_overrides o
                  where o.student_id = p_student and o.subject_id = p_subject and o.lesson_id is null),
                 exists (select 1 from public.subscriptions x where x.student_id = p_student and x.subject_id = p_subject
                         and now() between x.starts_at and x.ends_at))
$$;

-- ---------------------------------------------------------------- the admin team tries the game (practice only)
-- The real levels, doors and questions, but nothing is written: no state, no score, no streaks, no ranking, no draw.
-- Only the admin and the admin team. The answer key is never sent: the answer is checked here, one question at a time.
create or replace function public.quest_practice_worlds()
returns table (world uuid, name text, questions bigint)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, w.n from (
    select public.quest_academy() id, null::text name, (select count(*) from public.quest_questions q where q.active and q.subject_id is null) n, 0 o
    union all
    select s.id, s.name, count(q.id), 1 from public.subjects s join public.quest_questions q on q.subject_id = s.id and q.active
    group by s.id, s.name) w
  where public.is_admin() or public.is_manager()
  order by w.o, w.name
$$;

create or replace function public.quest_practice_begin(p_world uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  return jsonb_build_object('level', 1, 'best', 0, 'best_score', 0, 'score', 0, 'trial', false, 'practice', true,
    'questions', (select count(*) from public.quest_questions q where q.active and q.subject_id is not distinct from nullif(p_world, public.quest_academy())),
    'levels', public.quest_made(p_world));
end $$;

create or replace function public.quest_practice_door(p_world uuid, p_level int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q record; fixed uuid;
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  select l.question_id into fixed from public.quest_levels l
    where l.active and l.subject_id is not distinct from nullif(p_world, public.quest_academy())
    order by l.position, l.created_at, l.id offset greatest(coalesce(p_level, 1) - 1, 0) limit 1;
  select * into q from public.quest_questions x
    where x.active and x.subject_id is not distinct from nullif(p_world, public.quest_academy())
    order by (x.id = fixed) desc nulls last, random() limit 1;
  if not found then return jsonb_build_object('question', null); end if;
  return jsonb_build_object('question', jsonb_build_object('id', q.id, 'q', q.question, 'options', q.options, 'img', q.image),
    'seconds', q.seconds, 'total', q.seconds);
end $$;

create or replace function public.quest_practice_answer(p_question uuid, p_pick int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q record;
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  select * into q from public.quest_questions where id = p_question and active;
  if not found then raise exception 'no question'; end if;
  if p_pick is not null and p_pick = q.answer then return jsonb_build_object('ok', true, 'explain', q.explain); end if;
  return jsonb_build_object('ok', false, 'answer', q.answer, 'explain', q.explain);
end $$;
revoke execute on function public.quest_practice_worlds(), public.quest_practice_begin(uuid), public.quest_practice_door(uuid, int),
  public.quest_practice_answer(uuid, int) from public, anon;
grant execute on function public.quest_practice_worlds(), public.quest_practice_begin(uuid), public.quest_practice_door(uuid, int),
  public.quest_practice_answer(uuid, int) to authenticated, service_role;

-- the ranking of every world with each player's game streaks, for the admin and the admin team (read only)
create or replace function public.quest_watch()
returns table (world uuid, rank bigint, code text, name text, track text, score int, best int, runs int, streaks bigint)
language sql stable security definer set search_path = public as $$
  select x.world, x.rn, x.student_code, x.full_name, x.track, x.best_score, x.best, x.runs,
    coalesce((select sum(f.amount) from public.fun_points f where f.student_id = x.student_id and f.kind = 'quest'
              and f.subject_id is not distinct from nullif(x.world, public.quest_academy())), 0)
  from (
    select st.world, st.student_id, p.full_name, p.student_code, coalesce(u.short, u.name) track, st.best_score, st.best, st.runs,
      row_number() over (partition by st.world order by st.best_score desc, st.best desc, st.best_score_at nulls last, st.student_id) rn
    from public.quest_state st join public.profiles p on p.id = st.student_id and p.role = 'student' and not p.is_test
    left join public.universities u on u.id = p.university_id
    where st.runs > 0) x
  where x.rn <= 100 and (public.is_admin() or public.is_manager())
  order by x.world, x.rn
$$;
revoke execute on function public.quest_watch() from public, anon;
grant execute on function public.quest_watch() to authenticated, service_role;

notify pgrst, 'reload schema';
