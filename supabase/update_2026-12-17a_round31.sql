-- BoUdy Academy, round 31 (17 Dec 2026)
-- The real admin team (role 'manager', not a test account) never sees a test account or anything tied to one:
-- students, team members, chats, messages, requests, exams, devices, alerts, rankings and lists.
-- The admin (Boudy) and the test accounts themselves still see everything, so test mode works as before.
-- Safe to run more than once.

-- 1. small helpers (they read profiles with full rights, so the policies below never loop)
create or replace function public.r31_mgr_real() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'manager' and not is_test from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.r31_is_test(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is not null and coalesce((select is_test from public.profiles where id = p_id), false)
$$;
create or replace function public.r31_test_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.is_test from public.chats c join public.profiles s on s.id = c.student_id where c.id = p_chat), false)
$$;
create or replace function public.r31_test_attempt(p_attempt uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.is_test from public.exam_attempts a join public.profiles s on s.id = a.student_id where a.id = p_attempt), false)
$$;
create or replace function public.r31_test_question(p_question uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.is_test from public.questions q join public.profiles s on s.id = q.student_id where q.id = p_question), false)
$$;
create or replace function public.r31_course_opened(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  -- a friend "joined" once a whole course is open for them (the free site opens courses by hand, not by paying online)
  select exists (select 1 from public.access_overrides o where o.student_id = p_student and o.lesson_id is null and o.state in ('open','all'))
      or exists (select 1 from public.subscriptions s where s.student_id = p_student)
$$;
revoke all on function public.r31_course_opened(uuid) from public, anon;
grant execute on function public.r31_course_opened(uuid) to authenticated, service_role;
revoke all on function public.r31_mgr_real() from public, anon;
revoke all on function public.r31_is_test(uuid) from public, anon;
revoke all on function public.r31_test_chat(uuid) from public, anon;
revoke all on function public.r31_test_attempt(uuid) from public, anon;
revoke all on function public.r31_test_question(uuid) from public, anon;
grant execute on function public.r31_mgr_real() to authenticated, service_role;
grant execute on function public.r31_is_test(uuid) to authenticated, service_role;
grant execute on function public.r31_test_chat(uuid) to authenticated, service_role;
grant execute on function public.r31_test_attempt(uuid) to authenticated, service_role;
grant execute on function public.r31_test_question(uuid) to authenticated, service_role;

-- 2. a "restrictive" read rule on every table that names a person. It is added on top of the rules that
--    already exist, and it only ever removes rows for the real admin team; for everyone else it changes nothing.
do $$
declare
  t record; cols text[]; cond text; c text;
begin
  for t in
    select cl.relname as tab
    from pg_class cl join pg_namespace n on n.oid = cl.relnamespace
    where n.nspname = 'public' and cl.relkind = 'r'
  loop
    select array_agg(column_name::text order by column_name) into cols
    from information_schema.columns
    where table_schema = 'public' and table_name = t.tab
      and column_name in ('student_id', 'staff_id', 'assignee', 'requested_by');
    cond := null;
    if t.tab = 'profiles' then
      cond := 'not is_test';
    elsif t.tab in ('chat_messages', 'chat_waits') then
      cond := 'not public.r31_test_chat(chat_id)';
    elsif t.tab = 'exam_responses' then
      cond := 'not public.r31_test_attempt(attempt_id)';
    elsif t.tab = 'answers' then
      cond := 'not public.r31_test_question(question_id) and not public.r31_is_test(staff_id)';
    elsif cols is not null then
      foreach c in array cols loop
        cond := coalesce(cond || ' and ', '') || format('not public.r31_is_test(%I)', c);
      end loop;
    end if;
    if cond is not null then
      execute format('drop policy if exists r31_hide_test on public.%I', t.tab);
      execute format('create policy r31_hide_test on public.%I as restrictive for select to authenticated using ((select public.r31_mgr_real()) is not true or (%s))', t.tab, cond);
    end if;
  end loop;
end $$;

-- 3. lists made inside the database (they skip the read rules, so they filter themselves)
create or replace function public.team_jobs()
returns table (staff_id uuid, can_upload_pdf boolean, can_grade boolean, can_upload_video boolean)
language sql stable security definer set search_path = public as $$
  select sp.staff_id, sp.can_upload_pdf, sp.can_grade, sp.can_upload_video
  from public.staff_permissions sp
  where (public.is_admin() or public.is_manager())
    and not (public.r31_mgr_real() and public.r31_is_test(sp.staff_id))
$$;
grant execute on function public.team_jobs() to authenticated, service_role;

create or replace function public.academy_audience()
returns table (subject_id uuid, student_id uuid)
language sql stable security definer set search_path = public as $$
  select x.subject_id, x.student_id from (
    select o.subject_id, o.student_id from public.access_overrides o
      where o.lesson_id is null and o.state in ('open','all')
    union
    select s.subject_id, s.student_id from public.subscriptions s where now() between s.starts_at and s.ends_at
  ) x
  join public.profiles p on p.id = x.student_id and p.role = 'student' and not p.blocked
  where (public.is_admin() or public.is_manager())
    and not (p.is_test and public.r31_mgr_real())
    and not exists (select 1 from public.access_overrides l where l.student_id = x.student_id
      and l.subject_id = x.subject_id and l.lesson_id is null and l.state = 'locked')
$$;
grant execute on function public.academy_audience() to authenticated;

create or replace function public.my_access_requests_waiting() returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.access_requests q
  where q.status = 'new' and (public.is_admin() or public.is_manager() or public.owns_subject(q.subject_id))
    and not (public.r31_mgr_real() and public.r31_is_test(q.student_id))
$$;
grant execute on function public.my_access_requests_waiting() to authenticated;

create or replace function public.invite_admin()
returns table (id uuid, name text, code text, phone text, signed bigint, joined bigint, streaks bigint)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.student_code, p.phone, count(f.id),
    count(f.id) filter (where public.r31_course_opened(f.id)),
    coalesce((select sum(x.amount) from public.fun_points x where x.student_id = p.id and x.kind = 'invite'), 0)
  from public.profiles p
  join public.profiles f on f.ref_code = p.student_code and f.id <> p.id and f.role = 'student'
    and not (f.is_test and public.r31_mgr_real())
  where (public.is_admin() or public.manager_can('invite')) and p.role = 'student'
    and not (p.is_test and public.r31_mgr_real())
  group by p.id, p.full_name, p.student_code, p.phone
  order by 6 desc, 5 desc
  limit 300
$$;
grant execute on function public.invite_admin() to authenticated;


-- 4. support numbers: two new kinds. «إنستاباي» (a payment link, a name@instapay address or a number) and
--    «محفظة كاش» (a cash wallet number). «أرقام الدعم» becomes the only place for payment numbers: the game and the
--    support page read them from here. The old game-settings numbers are copied over once (and kept, unused).
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.support_contacts'::regclass and contype = 'c'
             and (pg_get_constraintdef(oid) like '%kind%' or pg_get_constraintdef(oid) like '%number%')
  loop
    execute format('alter table public.support_contacts drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.support_contacts add constraint support_contacts_kind_r31 check (kind in ('whatsapp','phone','instapay','wallet'));
alter table public.support_contacts add constraint support_contacts_number_r31 check (
  case when kind = 'instapay'
    then char_length(number) <= 300 and (number ~ '^https://\S+$' or number ~* '^[a-z0-9._-]{2,64}@instapay$' or number ~ '^\+?[0-9 ]{6,20}$')
    else number ~ '^\+?[0-9 ]{6,20}$' end);

insert into public.support_contacts (kind, label, number, position)
select 'wallet', 'محفظة كاش', w.n,
  coalesce((select max(position) from public.support_contacts), 0) + w.i
from (
  select m[1] as n, row_number() over () as i
  from public.fun_settings f,
       regexp_matches(regexp_replace(coalesce(f.pay_cash, ''), '(\d)[ -]+(?=\d)', '\1', 'g'), '(\+?\d{6,15})', 'g') as m
  where f.id
) w
where not exists (select 1 from public.support_contacts s where s.kind = 'wallet' and s.number = w.n);

insert into public.support_contacts (kind, label, number, position)
select 'instapay', 'إنستاباي', btrim(f.pay_instapay), coalesce((select max(position) from public.support_contacts), 0) + 1
from public.fun_settings f
where f.id and f.pay_instapay is not null
  and char_length(btrim(f.pay_instapay)) <= 300
  and (btrim(f.pay_instapay) ~ '^https://\S+$' or btrim(f.pay_instapay) ~* '^[a-z0-9._-]{2,64}@instapay$' or btrim(f.pay_instapay) ~ '^\+?[0-9 ]{6,20}$')
  and not exists (select 1 from public.support_contacts s where s.kind = 'instapay' and s.number = btrim(f.pay_instapay));

-- 5. «ادعُ صاحبك»: up to 10,000 streaks per friend, set to 6,000 now (only if it is still at the old 1,000 cap or below)
alter table public.fun_settings drop constraint if exists fun_settings_r28_check;
alter table public.fun_settings add constraint fun_settings_r28_check check (
  (pay_cash is null or char_length(pay_cash) <= 300) and (pay_instapay is null or char_length(pay_instapay) <= 300)
  and (quest_pitch is null or char_length(quest_pitch) <= 2000)
  and invite_streaks between 0 and 10000 and late_grace_hours between 1 and 336 and trial_lives between 1 and 10);
update public.fun_settings set invite_streaks = 6000 where id and invite_streaks <= 1000;

-- The inviter gets the streaks only when the friend signed up with their link AND the friend's first course is
-- opened. It happens on its own the moment the course opens, once per friend. Signing up alone gives nothing.
create or replace function public.invite_credit(p_friend uuid) returns int
language plpgsql security definer set search_path = public as $$
declare f record; inv uuid; w int; own uuid; n int := 0;
begin
  select id, ref_code into f from public.profiles
  where id = p_friend and role = 'student' and not is_test and not blocked and ref_code is not null;
  if f.id is null then return 0; end if;
  select id into inv from public.profiles
  where student_code = f.ref_code and id <> f.id and role = 'student' and not is_test and not blocked
  limit 1;
  if inv is null then return 0; end if;
  select case when invite_on then invite_streaks else 0 end into w from public.fun_settings where id;
  if coalesce(w, 0) <= 0 then return 0; end if;
  own := (select id from public.profiles where role = 'admin' and is_owner and not blocked order by created_at limit 1);
  insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
  values (inv, null, own, 'invite', w, f.id)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.invite_credit(uuid) from public, anon, authenticated;
grant execute on function public.invite_credit(uuid) to service_role;

create or replace function public.r31_invite_on_open() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.invite_credit(new.student_id);
  return null;
end $$;
revoke all on function public.r31_invite_on_open() from public, anon, authenticated;

drop trigger if exists r31_invite_on_open on public.access_overrides;
create trigger r31_invite_on_open after insert or update of state on public.access_overrides
  for each row when (new.lesson_id is null and new.state in ('open','all'))
  execute function public.r31_invite_on_open();
drop trigger if exists r31_invite_on_sub on public.subscriptions;
create trigger r31_invite_on_sub after insert on public.subscriptions
  for each row execute function public.r31_invite_on_open();

-- the student's page still settles on open (in case the streak amount was 0 when the course opened)
create or replace function public.invite_settle() returns int
language plpgsql security definer set search_path = public as $$
declare me record; n int := 0; f record;
begin
  select id, student_code, role, is_test into me from public.profiles where id = auth.uid() and not blocked;
  if me.id is null or me.role <> 'student' or me.student_code is null or me.is_test then return 0; end if;
  for f in select p.id from public.profiles p
           where p.ref_code = me.student_code and p.id <> me.id and p.role = 'student' and public.r31_course_opened(p.id)
  loop
    n := n + public.invite_credit(f.id);
  end loop;
  return n;
end $$;

create or replace function public.my_invites() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', p.student_code,
    'signed', (select count(*) from public.profiles f where f.ref_code = p.student_code and f.id <> p.id and f.role = 'student'),
    'joined', (select count(*) from public.profiles f where f.ref_code = p.student_code and f.id <> p.id and f.role = 'student'
               and not f.is_test and public.r31_course_opened(f.id)),
    'streaks', (select coalesce(sum(amount), 0) from public.fun_points x where x.student_id = p.id and x.kind = 'invite'),
    'per', (select case when invite_on then invite_streaks else 0 end from public.fun_settings where id),
    'on', (select invite_on from public.fun_settings where id))
  from public.profiles p where p.id = auth.uid() and p.role = 'student'
$$;

create or replace function public.invite_board()
returns table (name text, avatar text, joined bigint, me boolean)
language sql stable security definer set search_path = public as $$
  select split_part(btrim(p.full_name), ' ', 1), p.avatar_path, count(*), p.id = auth.uid()
  from public.profiles f
  join public.profiles p on p.student_code = f.ref_code and p.id <> f.id and p.role = 'student' and not p.is_test and not p.blocked
  where f.role = 'student' and not f.is_test and f.ref_code is not null
    and public.r31_course_opened(f.id)
    and auth.uid() is not null
  group by p.id, p.full_name, p.avatar_path
  order by count(*) desc, min(f.created_at)
  limit 10
$$;
revoke execute on function public.invite_settle(), public.my_invites(), public.invite_board() from public, anon;
grant execute on function public.invite_settle(), public.my_invites(), public.invite_board() to authenticated, service_role;

-- friends whose course is already open get counted now (once)
select public.invite_credit(f.id)
from public.profiles f
where f.role = 'student' and f.ref_code is not null and public.r31_course_opened(f.id);

-- 6. team pay: two new entries the admin writes by hand
--    «قبض» (wage): pay the admin types directly, e.g. this week's pay for the admin team. It adds to the balance.
--    «سلفة» (advance): money handed over early. It comes off the balance like a payout, and the balance can go
--    below zero (it then shows as a minus amount). In the totals it counts as paid, not as a deduction.
--    Scientific team pay is unchanged (sessions + bonuses − deductions).
alter table public.pay_ledger drop constraint if exists pay_ledger_kind_check;
alter table public.pay_ledger add constraint pay_ledger_kind_check
  check (kind in ('session','late','noreply','bonus','deduction','payout','wage','advance'));
drop policy if exists pl_write on public.pay_ledger;
create policy pl_write on public.pay_ledger for insert to authenticated
  with check (public.is_admin() and kind in ('bonus','deduction','wage','advance'));
drop policy if exists pl_del on public.pay_ledger;
create policy pl_del on public.pay_ledger for delete to authenticated
  using (public.is_admin() and kind in ('bonus','deduction','wage','advance'));

create or replace function public.staff_balance(p_staff uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when kind in ('session','bonus','wage') then amount else -amount end), 0)
  from public.pay_ledger where staff_id = p_staff
    and (auth.uid() is null or p_staff = auth.uid() or public.is_admin())
$$;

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
    (select coalesce(sum(amount), 0) from p where kind in ('bonus','wage')), (select coalesce(sum(amount), 0) from p where kind = 'deduction'),
    (select coalesce(sum(case when kind in ('session','bonus','wage') then amount when kind in ('payout','advance') then 0 else -amount end), 0) from p),
    (select coalesce(sum(t.minutes), 0) from public.staff_activity t where t.staff_id = p_staff
       and t.day >= (p_from at time zone 'Africa/Cairo')::date and t.day <= (p_to at time zone 'Africa/Cairo')::date)::bigint,
    (select count(*) from w), (select avg(response_sec)::int from w), (select count(*) from w where w.late),
    public.staff_balance(p_staff),
    (select coalesce(sum(case when kind in ('session','bonus','wage') then amount when kind in ('payout','advance') then 0 else -amount end), 0) from l),
    (select coalesce(sum(amount), 0) from l where kind in ('payout','advance')),
    (select count(*) from l where kind = 'payout');
end $$;

-- 7. students
-- 7a. «جديد» next to a student who signed up after this round, until the admin opens their page.
--     One row per new student; the admin's opening deletes it. Only the admin reads or deletes these rows.
--     Students who already have accounts get no row, so the list starts clean.
create table if not exists public.new_students (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.new_students enable row level security;
drop policy if exists new_students_admin_read on public.new_students;
create policy new_students_admin_read on public.new_students for select to authenticated using (public.is_admin());
drop policy if exists new_students_admin_delete on public.new_students;
create policy new_students_admin_delete on public.new_students for delete to authenticated using (public.is_admin());
grant select, delete on public.new_students to authenticated;
grant all on public.new_students to service_role;

create or replace function public.r31_mark_new_student() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'student' and not coalesce(new.is_test, false) then
    insert into public.new_students(student_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function public.r31_mark_new_student() from public, anon, authenticated;
drop trigger if exists r31_new_student on public.profiles;
create trigger r31_new_student after insert on public.profiles
  for each row execute function public.r31_mark_new_student();

-- 7b. the university ID of a Misr University for Science and Technology (MUST) student: digits only.
--     The student writes it once; after that only the admin changes it. One real student per ID.
alter table public.profiles add column if not exists must_id text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_must_id_ok') then
    alter table public.profiles add constraint profiles_must_id_ok check (must_id is null or must_id ~ '^[0-9]{5,12}$');
  end if;
end $$;
create unique index if not exists profiles_must_id_real on public.profiles (must_id) where must_id is not null and not is_test;

create or replace function public.r31_keep_must_id() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and old.must_id is not null and new.must_id is distinct from old.must_id then
    raise exception 'not allowed';
  end if;
  return new;
end $$;
revoke all on function public.r31_keep_must_id() from public, anon, authenticated;
drop trigger if exists r31_keep_must_id on public.profiles;
create trigger r31_keep_must_id before update of must_id on public.profiles
  for each row execute function public.r31_keep_must_id();

-- 8. «طلب فتح الكورس» chats: the student never gets the name or the account of the team member who replied,
--    old replies included. The student reads the team's replies only through request_chat_messages(), which
--    answers «فريق BoUdy» with no name and no account. Question chats are unchanged. The admin and the team
--    read every message as before.
create or replace function public.r31_team() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role <> 'student' and not blocked from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.r31_req_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.chats where id = p_chat and purpose = 'open_request')
$$;
revoke all on function public.r31_team() from public, anon;
revoke all on function public.r31_req_chat(uuid) from public, anon;
grant execute on function public.r31_team() to authenticated;
grant execute on function public.r31_req_chat(uuid) to authenticated;

drop policy if exists r31_req_team_name on public.chat_messages;
create policy r31_req_team_name on public.chat_messages as restrictive for select to authenticated
  using (not from_staff or (select public.r31_team()) or not public.r31_req_chat(chat_id));

create or replace function public.request_chat_messages(p_chat uuid)
returns table (id uuid, kind text, body text, duration_sec int, from_staff boolean, sender_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.kind, m.body, m.duration_sec, m.from_staff,
         case when m.from_staff then 'فريق BoUdy' else m.sender_name end, m.created_at
  from public.chat_messages m
  join public.chats c on c.id = m.chat_id
  where m.chat_id = p_chat and c.student_id = auth.uid()
  order by m.created_at
  limit 500
$$;
revoke all on function public.request_chat_messages(uuid) from public, anon;
grant execute on function public.request_chat_messages(uuid) to authenticated;

-- a photo or voice note in the student's own chat (the team's ones in a request chat are not readable directly)
create or replace function public.my_chat_file(p_msg uuid) returns text
language sql stable security definer set search_path = public as $$
  select m.file_path from public.chat_messages m join public.chats c on c.id = m.chat_id
  where m.id = p_msg and c.student_id = auth.uid()
$$;
revoke all on function public.my_chat_file(uuid) from public, anon;
grant execute on function public.my_chat_file(uuid) to authenticated;

notify pgrst, 'reload schema';
