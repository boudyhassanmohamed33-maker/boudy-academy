-- Round 28 (Dec 15): prizes with pictures, and "Real-life application" for lessons
-- * BoUdy Quest prizes:
--   - The big prize (the one in the game settings) now takes a picture. It goes to the enrolled student with the
--     highest score in the academy world, across the whole academy.
--   - The admin adds as many other prizes as he likes, each with a title, details, a picture, an end date and the
--     place that wins it (1st, 2nd, ...). A prize is for the whole academy or for ONE course: a course prize goes to
--     the top students of that course's world, and only students who have that course open can win it.
--   - Every student sees all the prizes (the course ones say which course they are for), with who leads each now.
-- * Real-life application: the teacher (or the admin) writes where a lesson's science is used in real life, with an
--   optional picture and link, for one lesson, several lessons, or the whole course. Students who can open the
--   lesson see it under the lesson video and on its own page.
-- Run after round 27 (update_2026-12-15w_round27.sql). Safe to run more than once.

-- ---------------------------------------------------------------- the big prize's picture
alter table public.fun_settings add column if not exists quest_prize_image text;
alter table public.fun_settings drop constraint if exists fun_settings_quest_prize_image_check;
alter table public.fun_settings add constraint fun_settings_quest_prize_image_check check (
  quest_prize_image is null or quest_prize_image ~ '^academy/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');

-- ---------------------------------------------------------------- more prizes (the admin's)
create table if not exists public.quest_prizes (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete cascade,     -- null = the whole academy
  place int not null default 1 check (place between 1 and 10),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  details text check (details is null or char_length(details) <= 600),
  image_path text check (image_path is null or image_path ~ '^academy/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'),
  until date,
  live boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null default auth.uid()
);
create index if not exists quest_prizes_subject on public.quest_prizes (subject_id);
alter table public.quest_prizes enable row level security;
drop policy if exists qp_admin on public.quest_prizes;
create policy qp_admin on public.quest_prizes for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.quest_prizes from anon;
grant select, insert, update, delete on public.quest_prizes to authenticated;
grant all on public.quest_prizes to service_role;

-- is this student in a course now? p_subject = that course, or null = any course (a locked course never counts)
create or replace function public.quest_enrolled(p_student uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from (
      select o.subject_id from public.access_overrides o
        where o.student_id = p_student and o.lesson_id is null and o.state in ('open','all')
      union
      select s.subject_id from public.subscriptions s
        where s.student_id = p_student and now() between s.starts_at and s.ends_at) x
    where (p_subject is null or x.subject_id = p_subject)
      and not exists (select 1 from public.access_overrides l
        where l.student_id = p_student and l.subject_id = x.subject_id and l.lesson_id is null and l.state = 'locked'))
$$;
revoke execute on function public.quest_enrolled(uuid, uuid) from public, anon, authenticated;
grant execute on function public.quest_enrolled(uuid, uuid) to service_role;

-- who holds this place in a world now: real enrolled students only (no rivals, no test accounts, no free runs).
-- The academy world counts every track together; a course world counts that course's students.
create or replace function public.quest_place(p_world uuid, p_place int)
returns table (student_id uuid, code text, score int, avatar text)
language sql stable security definer set search_path = public as $$
  select x.student_id, x.code, x.best_score, x.avatar_path from (
    select st.student_id, coalesce(nullif(btrim(p.student_code), ''), '—') code, st.best_score, p.avatar_path,
      row_number() over (order by st.best_score desc, st.best desc, st.best_score_at nulls last, st.best_at nulls last, st.student_id) rn
    from public.quest_state st
    join public.profiles p on p.id = st.student_id and p.role = 'student' and not p.is_test and not p.blocked
    where st.world = p_world and st.runs > 0 and st.best_score > 0
      and public.quest_enrolled(st.student_id, case when p_world = public.quest_academy() then null else p_world end)) x
  where x.rn = p_place
$$;
revoke execute on function public.quest_place(uuid, int) from public, anon, authenticated;
grant execute on function public.quest_place(uuid, int) to service_role;

-- every prize running now, for everyone who may open the game (and the team), with who leads it now
drop function if exists public.quest_prize_list();
create or replace function public.quest_prize_list()
returns table (id uuid, main boolean, subject_id uuid, course text, place int, title text, details text, image text,
               until date, leader_code text, leader_score int, leader_avatar text, mine boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare d date := (now() at time zone 'Africa/Cairo')::date;
begin
  if auth.uid() is null then return; end if;
  if not public.is_staff() and not public.quest_world_ok(public.quest_academy()) then return; end if;
  return query
  select z.id, z.main, z.subject_id, z.course, z.place, z.title, z.details, z.image, z.until,
         z.leader_code, z.leader_score, z.leader_avatar, z.mine
  from (
    select null::uuid id, true main, null::uuid subject_id, null::text course, 1 place, btrim(f.quest_prize) title,
           null::text details, f.quest_prize_image image, f.quest_prize_until until,
           l.code leader_code, l.score leader_score, l.avatar leader_avatar, coalesce(l.student_id = auth.uid(), false) mine,
           null::timestamptz made
    from public.fun_settings f
    left join lateral public.quest_place(public.quest_academy(), 1) l on true
    where f.id and nullif(btrim(coalesce(f.quest_prize, '')), '') is not null
      and (f.quest_prize_until is null or f.quest_prize_until >= d)
    union all
    select p.id, false, p.subject_id, s.name, p.place, p.title, p.details, p.image_path, p.until,
           l.code, l.score, l.avatar, coalesce(l.student_id = auth.uid(), false), p.created_at
    from public.quest_prizes p
    left join public.subjects s on s.id = p.subject_id
    left join lateral public.quest_place(coalesce(p.subject_id, public.quest_academy()), p.place) l on true
    where p.live and (p.until is null or p.until >= d) and (p.subject_id is null or s.published)
  ) z
  order by z.main desc, (z.subject_id is not null), z.course nulls first, z.place, z.made;
end $$;
revoke execute on function public.quest_prize_list() from public, anon;
grant execute on function public.quest_prize_list() to authenticated, service_role;

-- ---------------------------------------------------------------- real-life application
create table if not exists public.real_apps (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  lesson_ids uuid[] not null default '{}',                               -- empty = every lesson of the course
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text check (body is null or char_length(body) <= 4000),
  image_path text check (image_path is null or image_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'),
  link text check (link is null or (char_length(link) <= 500 and link ~ '^https://[^\s]+$')),
  live boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null default auth.uid()
);
create index if not exists real_apps_subject on public.real_apps (subject_id, position);
create index if not exists real_apps_lessons on public.real_apps using gin (lesson_ids);

-- the lessons must be lessons of the same course, and the picture must sit in that course's folder
create or replace function public.real_apps_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.lesson_ids := coalesce((select array_agg(distinct x) from unnest(coalesce(new.lesson_ids, '{}')) x), '{}');
  if exists (select 1 from unnest(new.lesson_ids) x
             where not exists (select 1 from public.lessons l where l.id = x and l.subject_id = new.subject_id)) then
    raise exception 'lesson not in course';
  end if;
  if new.image_path is not null and split_part(new.image_path, '/', 1) <> new.subject_id::text then
    raise exception 'bad picture';
  end if;
  return new;
end $$;
drop trigger if exists real_apps_check on public.real_apps;
create trigger real_apps_check before insert or update on public.real_apps for each row execute function public.real_apps_check();

alter table public.real_apps enable row level security;
drop policy if exists ra_staff on public.real_apps;
create policy ra_staff on public.real_apps for all to authenticated
  using (public.owns_subject(subject_id)) with check (public.owns_subject(subject_id));
revoke all on public.real_apps from anon;
grant select, insert, update, delete on public.real_apps to authenticated;
grant all on public.real_apps to service_role;

-- a lesson's real-life applications: for the course's staff, and for students who may open the lesson
drop function if exists public.my_lesson_real(uuid);
create or replace function public.my_lesson_real(p_lesson uuid)
returns table (id uuid, title text, body text, image text, link text, lessons int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare sid uuid := (select subject_id from public.lessons where id = p_lesson); staff boolean;
begin
  if auth.uid() is null or sid is null then return; end if;
  staff := public.owns_subject(sid);
  if not staff then
    if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then return; end if;
    if not public.can_view_lesson(auth.uid(), p_lesson) then return; end if;
  end if;
  return query
  select a.id, a.title, a.body, a.image_path, a.link, cardinality(a.lesson_ids)
  from public.real_apps a
  where a.subject_id = sid and a.live and (cardinality(a.lesson_ids) = 0 or p_lesson = any(a.lesson_ids))
  order by cardinality(a.lesson_ids) = 0, a.position, a.created_at;
end $$;
revoke execute on function public.my_lesson_real(uuid) from public, anon;
grant execute on function public.my_lesson_real(uuid) to authenticated, service_role;


-- ================================================================ round 28, part 2 (notes of 15 Dec afternoon)
-- Everything below is also safe to run more than once.

-- ---------------------------------------------------------------- settings used by several parts
alter table public.fun_settings add column if not exists pay_cash text;          -- cash wallet numbers shown to students
alter table public.fun_settings add column if not exists pay_instapay text;      -- InstaPay address/number shown to students
alter table public.fun_settings add column if not exists quest_pitch text;       -- lines shown at the doors of the free game
alter table public.fun_settings add column if not exists invite_on boolean not null default true;
alter table public.fun_settings add column if not exists invite_streaks int not null default 20;
alter table public.fun_settings add column if not exists late_grace_hours int not null default 24;
alter table public.fun_settings add column if not exists trial_lives int not null default 3;
alter table public.fun_settings drop constraint if exists fun_settings_r28_check;
alter table public.fun_settings add constraint fun_settings_r28_check check (
  (pay_cash is null or char_length(pay_cash) <= 300) and (pay_instapay is null or char_length(pay_instapay) <= 300)
  and (quest_pitch is null or char_length(quest_pitch) <= 2000)
  and invite_streaks between 0 and 1000 and late_grace_hours between 1 and 336 and trial_lives between 1 and 10);

-- ---------------------------------------------------------------- streaks («استريكات»): new kinds
alter table public.fun_points drop constraint if exists fun_points_kind_check;
alter table public.fun_points add constraint fun_points_kind_check
  check (kind in ('activity','watch','homework','redeem','refund','quest','exam','invite','duel'));
drop index if exists public.fun_points_once;
create unique index if not exists fun_points_once on public.fun_points (student_id, kind, ref)
  where kind in ('activity','watch','homework','quest','exam','invite','duel');

-- the teacher sets how many streaks: per exam (passed), per right game answer in his course, per duel won
alter table public.exams add column if not exists streaks int not null default 0;
alter table public.exams add column if not exists pass_pct int not null default 50;
alter table public.exams drop constraint if exists exams_r28_check;
alter table public.exams add constraint exams_r28_check check (streaks between 0 and 1000 and pass_pct between 1 and 100);
alter table public.subjects add column if not exists quest_streaks int;          -- null = the academy's number
alter table public.subjects add column if not exists duels_on boolean not null default false;
alter table public.subjects add column if not exists duel_streaks int not null default 5;
alter table public.subjects drop constraint if exists subjects_r28_check;
alter table public.subjects add constraint subjects_r28_check check (
  (quest_streaks is null or quest_streaks between 0 and 1000) and duel_streaks between 0 and 1000);

-- the course's teacher (or the admin) sets the game and duel streaks of his course
create or replace function public.set_course_streaks(p_subject uuid, p_quest int, p_duels boolean, p_duel int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or (public.is_teacher() and public.owns_subject(p_subject))) then raise exception 'not allowed'; end if;
  update public.subjects set quest_streaks = case when p_quest is null or p_quest < 0 then null else least(p_quest, 1000) end,
      duels_on = coalesce(p_duels, duels_on), duel_streaks = greatest(0, least(coalesce(p_duel, duel_streaks), 1000))
    where id = p_subject;
end $$;
revoke all on function public.set_course_streaks(uuid, int, boolean, int) from public, anon;
grant execute on function public.set_course_streaks(uuid, int, boolean, int) to authenticated, service_role;

-- has this attempt passed? (graded: the total; waiting for essay marks: the automatic part alone)
create or replace function public.attempt_passed(a public.exam_attempts, p_pct int) returns boolean
language sql immutable as $$
  select a.status in ('submitted','graded') and coalesce(a.max_score, 0) > 0
    and coalesce(case when a.status = 'graded' then a.total else a.auto_score end, 0) * 100 >= a.max_score * coalesce(p_pct, 50)
$$;

-- streaks for a passed exam (once per exam)
create or replace function public.fun_exam_streaks() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  select x.id, x.streaks, x.pass_pct, x.subject_id into e from public.exams x where x.id = new.exam_id;
  if coalesce(e.streaks, 0) > 0 and public.attempt_passed(new, e.pass_pct)
     and not coalesce((select is_test from public.profiles where id = new.student_id), false) then
    insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
      values (new.student_id, e.subject_id, (select teacher_id from public.subjects where id = e.subject_id), 'exam', e.streaks, e.id)
      on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists fun_exam_streaks on public.exam_attempts;
create trigger fun_exam_streaks after insert or update of status, total, auto_score on public.exam_attempts
  for each row execute function public.fun_exam_streaks();
revoke execute on function public.fun_exam_streaks() from public, anon, authenticated;

-- ---------------------------------------------------------------- school courses: pass the lesson's exam (50%) to open the next
create or replace function public.lesson_exam_block(p_student uuid, p_lesson uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select pl.id
  from public.lessons l
  join public.subjects s on s.id = l.subject_id
  join public.universities u on u.id = s.university_id
  join public.lessons pl on pl.subject_id = l.subject_id and pl.position < l.position
  join public.exams e on e.lesson_id = pl.id and e.published
  where l.id = p_lesson and u.kind in ('school','prep')
    and (auth.uid() is null or auth.uid() = p_student or public.is_staff() or public.is_manager())
    and not exists (select 1 from public.exam_attempts a where a.exam_id = e.id and a.student_id = p_student
                    and public.attempt_passed(a, e.pass_pct))
    -- an exam that closed before the student took it does not block; one he took and failed does
    and ((e.closes_at is null or e.closes_at > now())
         or exists (select 1 from public.exam_attempts a where a.exam_id = e.id and a.student_id = p_student))
  order by pl.position desc
  limit 1
$$;
revoke execute on function public.lesson_exam_block(uuid, uuid) from public, anon;
grant execute on function public.lesson_exam_block(uuid, uuid) to authenticated, service_role;

-- a lesson the staff opened by hand for this student is never blocked by the exam rule
create or replace function public.can_view_lesson(p_student uuid, p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare l record; r text; lov text; sov text; ok boolean := false;
begin
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  select role into r from public.profiles where id = p_student and not blocked;
  if r is null then return false; end if;
  select * into l from public.lessons where id = p_lesson;
  if l is null then return false; end if;
  if r in ('teacher','admin') then return public.staff_has_subject(p_student, l.subject_id); end if;
  if r <> 'student' or not public.student_ok(p_student) then return false; end if;
  select state into lov from public.access_overrides
    where student_id = p_student and lesson_id = p_lesson;
  if lov = 'locked' then return false; end if;
  if not public.has_subject_access(p_student, l.subject_id) then return false; end if;
  select state into sov from public.access_overrides
    where student_id = p_student and subject_id = l.subject_id and lesson_id is null;
  if sov = 'all' or lov = 'open' then ok := true;
  elsif exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = l.subject_id and now() between starts_at and ends_at) then ok := true;
  else ok := l.free_preview; end if;
  if ok and coalesce(lov, '') <> 'open' and public.lesson_exam_block(p_student, p_lesson) is not null then return false; end if;
  return ok;
end $$;
revoke execute on function public.can_view_lesson(uuid, uuid) from public, anon;
grant execute on function public.can_view_lesson(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- school students print without asking
create or replace function public.print_free(p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select u.kind in ('school','prep') from public.subjects s join public.universities u on u.id = s.university_id
    where s.id = p_subject), false)
$$;
revoke execute on function public.print_free(uuid) from public, anon;
grant execute on function public.print_free(uuid) to authenticated, service_role;

create or replace function public.use_print(p_subject uuid, p_kind text, p_file uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if auth.uid() is null or not public.student_ok(auth.uid())
     or coalesce((select role from public.profiles where id = auth.uid()), '') <> 'student'
     or not public.has_subject_access(auth.uid(), p_subject) then
    return false;
  end if;
  if public.print_free(p_subject) then return true; end if;
  select id into rid from public.print_requests
    where student_id = auth.uid() and file_kind = p_kind and file_id = p_file and status = 'approved' for update;
  if rid is null then
    select id into rid from public.print_requests
      where student_id = auth.uid() and subject_id = p_subject and file_id is null and status = 'approved' for update;
  end if;
  if rid is null then return false; end if;
  update public.print_requests set status = 'used', used_at = now() where id = rid;
  return true;
end $$;
revoke execute on function public.use_print(uuid, text, uuid) from public, anon;
grant execute on function public.use_print(uuid, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- a teacher gives tasks to the assistants of his own courses
create or replace function public.teacher_can_task(p_assignee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select me.role = 'teacher' and not me.blocked from public.profiles me where me.id = auth.uid()), false)
    and exists (select 1 from public.profiles a where a.id = p_assignee and a.role = 'assistant' and not a.blocked and a.removed_at is null)
    and exists (select 1 from public.staff_subjects sa where sa.staff_id = p_assignee
                and (exists (select 1 from public.staff_subjects st where st.staff_id = auth.uid() and st.subject_id = sa.subject_id)
                     or exists (select 1 from public.subjects s where s.id = sa.subject_id and s.teacher_id = auth.uid())))
$$;
revoke execute on function public.teacher_can_task(uuid) from public, anon;
grant execute on function public.teacher_can_task(uuid) to authenticated, service_role;

drop policy if exists st_teacher_read on public.staff_tasks;
drop policy if exists st_teacher_ins on public.staff_tasks;
drop policy if exists st_teacher_del on public.staff_tasks;
create policy st_teacher_read on public.staff_tasks for select to authenticated
  using (created_by = auth.uid() and public.is_teacher());
create policy st_teacher_ins on public.staff_tasks for insert to authenticated
  with check (created_by = auth.uid() and public.teacher_can_task(assignee) and amount = 0 and not amount_pending
    and grant_kind is null and status = 'open' and ledger_id is null
    and (lesson_id is null or public.owns_subject((select l.subject_id from public.lessons l where l.id = lesson_id))));
create policy st_teacher_del on public.staff_tasks for delete to authenticated
  using (created_by = auth.uid() and public.is_teacher() and status in ('open','returned'));
grant select, insert, delete on public.staff_tasks to authenticated;

-- the admin reviews every task; a teacher reviews the tasks he gave (they carry no money)
create or replace function public.task_review(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; paid boolean; n text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  select * into r from public.staff_tasks where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if not (public.is_admin() or (r.created_by = auth.uid() and public.is_teacher() and r.amount = 0 and r.ledger_id is null)) then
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

-- ---------------------------------------------------------------- the admin assistant: what the admin lets him see and do
create table if not exists public.manager_perms (
  staff_id uuid primary key references public.profiles(id) on delete cascade,
  perms jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.manager_perms enable row level security;
drop policy if exists mp_read on public.manager_perms;
drop policy if exists mp_admin on public.manager_perms;
create policy mp_read on public.manager_perms for select to authenticated using (staff_id = auth.uid() or public.is_admin());
create policy mp_admin on public.manager_perms for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.manager_perms from anon;
grant select, insert, update, delete on public.manager_perms to authenticated;
grant all on public.manager_perms to service_role;

-- may the signed-in admin assistant use this part? (every part is on until the admin turns it off;
-- "lesson_view" — watching a lesson once and reading its PDF — and "prints" — deciding print requests — are off until the admin turns them on)
create or replace function public.manager_can(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_manager() and coalesce(
    (select case when jsonb_typeof(mp.perms -> p_key) = 'boolean' then (mp.perms ->> p_key)::boolean end
       from public.manager_perms mp where mp.staff_id = auth.uid()),
    p_key not in ('lesson_view', 'prints'))
$$;
revoke execute on function public.manager_can(text) from public, anon;
grant execute on function public.manager_can(text) to authenticated, service_role;

-- the admin assistant watches a lesson once: the first open starts a 3-hour window, then it closes
-- (the admin can give it again with manager_lesson_reset)
create table if not exists public.manager_lesson_views (
  staff_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  first_at timestamptz not null default now(),
  primary key (staff_id, lesson_id)
);
alter table public.manager_lesson_views enable row level security;
drop policy if exists mlv_read on public.manager_lesson_views;
create policy mlv_read on public.manager_lesson_views for select to authenticated using (staff_id = auth.uid() or public.is_admin());
grant select on public.manager_lesson_views to authenticated;
grant all on public.manager_lesson_views to service_role;

create or replace function public.manager_open_lesson(p_lesson uuid) returns text
language plpgsql security definer set search_path = public as $$
declare f timestamptz;
begin
  if not public.manager_can('lesson_view') then return 'off'; end if;
  if not exists (select 1 from public.lessons where id = p_lesson) then return 'off'; end if;
  insert into public.manager_lesson_views (staff_id, lesson_id) values (auth.uid(), p_lesson) on conflict do nothing;
  select first_at into f from public.manager_lesson_views where staff_id = auth.uid() and lesson_id = p_lesson;
  if now() <= f + interval '3 hours' then return 'ok'; end if;
  return 'used';
end $$;
create or replace function public.manager_lesson_state(p_lesson uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when not public.manager_can('lesson_view') then 'off'
    when not exists (select 1 from public.manager_lesson_views v where v.staff_id = auth.uid() and v.lesson_id = p_lesson) then 'new'
    when exists (select 1 from public.manager_lesson_views v where v.staff_id = auth.uid() and v.lesson_id = p_lesson
                 and now() <= v.first_at + interval '3 hours') then 'ok'
    else 'used' end
$$;
create or replace function public.manager_lesson_reset(p_staff uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  delete from public.manager_lesson_views where staff_id = p_staff;
end $$;
revoke execute on function public.manager_open_lesson(uuid), public.manager_lesson_state(uuid), public.manager_lesson_reset(uuid) from public, anon;
grant execute on function public.manager_open_lesson(uuid), public.manager_lesson_state(uuid), public.manager_lesson_reset(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- watching a lesson: done, deadline, view limit
alter table public.lessons add column if not exists watch_by timestamptz;         -- the teacher's deadline for this lesson
alter table public.lessons add column if not exists max_views int not null default 3;   -- 0 = no limit
alter table public.lessons drop constraint if exists lessons_max_views_check;
alter table public.lessons add constraint lessons_max_views_check check (max_views between 0 and 100);
alter table public.lesson_views add column if not exists done_at timestamptz;
alter table public.lesson_views add column if not exists counted int not null default 0;   -- views counted against the limit
alter table public.lesson_views add column if not exists counted_at timestamptz;
alter table public.lesson_views add column if not exists extra_views int not null default 0;

-- how many views are left for the signed-in student (null = no limit)
create or replace function public.views_left(p_lesson uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when coalesce(l.max_views, 0) = 0 then null
    else greatest(0, l.max_views + coalesce(v.extra_views, 0) - coalesce(v.counted, 0)
      -- a view goes on for 2 hours after it started (a reload is not a new view)
      + case when v.counted_at is not null and now() < v.counted_at + interval '2 hours' then 1 else 0 end) end
  from public.lessons l
  left join public.lesson_views v on v.lesson_id = l.id and v.student_id = auth.uid()
  where l.id = p_lesson
$$;
revoke execute on function public.views_left(uuid) from public, anon;
grant execute on function public.views_left(uuid) to authenticated, service_role;

-- 'open' | 'play' (counts a view) | 'done' (watched to the end). Returns true the first time a lesson is done.
drop function if exists public.log_lesson_view2(uuid, text);
create or replace function public.log_lesson_view2(p_lesson uuid, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record; l record; first_done boolean := false; counts boolean := false;
begin
  if p_kind not in ('open','play','done') then return '{}'::jsonb; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then return '{}'::jsonb; end if;
  if not public.can_view_lesson(auth.uid(), p_lesson) then return '{}'::jsonb; end if;
  select * into l from public.lessons where id = p_lesson;
  insert into public.lesson_views (student_id, lesson_id, opens, plays) values (auth.uid(), p_lesson, 0, 0) on conflict do nothing;
  select * into v from public.lesson_views where student_id = auth.uid() and lesson_id = p_lesson for update;
  if p_kind = 'open' then
    update public.lesson_views set opens = opens + case when opens = 0 or now() - last_at >= interval '30 seconds' then 1 else 0 end,
      last_at = now() where student_id = auth.uid() and lesson_id = p_lesson;
  elsif p_kind = 'play' then
    counts := coalesce(l.max_views, 0) > 0 and (v.counted_at is null or now() >= v.counted_at + interval '2 hours');
    if counts and v.counted >= l.max_views + v.extra_views then
      return jsonb_build_object('blocked', true);
    end if;
    update public.lesson_views set plays = plays + 1, last_at = now(),
        counted = counted + case when counts then 1 else 0 end,
        counted_at = case when counts then now() else counted_at end
      where student_id = auth.uid() and lesson_id = p_lesson;
  else
    if v.done_at is null then
      update public.lesson_views set done_at = now(), last_at = now() where student_id = auth.uid() and lesson_id = p_lesson;
      first_done := true;
      update public.lesson_late set cleared_at = now() where student_id = auth.uid() and lesson_id = p_lesson and cleared_at is null and held_at is null;
    end if;
  end if;
  return jsonb_build_object('first_done', first_done, 'left', public.views_left(p_lesson));
end $$;

-- more views: the student asks, the staff approve
create table if not exists public.view_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  extra int,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists view_requests_pending on public.view_requests (student_id, lesson_id) where status = 'pending';
create index if not exists view_requests_status on public.view_requests (status, created_at desc);
alter table public.view_requests enable row level security;
drop policy if exists vr_read on public.view_requests;
create policy vr_read on public.view_requests for select to authenticated
  using (student_id = auth.uid() or public.owns_subject(subject_id) or public.manager_can('requests'));
grant select on public.view_requests to authenticated;
grant all on public.view_requests to service_role;

create or replace function public.request_views(p_lesson uuid, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select subject_id into sid from public.lessons where id = p_lesson;
  if sid is null or not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked)
     or not public.can_view_lesson(auth.uid(), p_lesson) then raise exception 'not allowed'; end if;
  insert into public.view_requests (student_id, lesson_id, subject_id, note)
    values (auth.uid(), p_lesson, sid, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
    on conflict (student_id, lesson_id) where status = 'pending' do nothing;
  return 'pending';
end $$;

create or replace function public.decide_views(p_id uuid, p_ok boolean, p_extra int) returns uuid
language plpgsql security definer set search_path = public as $$
declare r record; n int := greatest(1, least(coalesce(p_extra, 1), 20));
begin
  select * into r from public.view_requests where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if not (public.is_admin() or public.manager_can('requests') or (public.is_teacher() and public.owns_subject(r.subject_id))) then
    raise exception 'not allowed';
  end if;
  if r.status <> 'pending' then return r.student_id; end if;
  update public.view_requests set status = case when p_ok then 'approved' else 'rejected' end,
    extra = case when p_ok then n else null end, decided_by = auth.uid(), decided_at = now() where id = p_id;
  if p_ok then
    insert into public.lesson_views (student_id, lesson_id, opens, plays) values (r.student_id, r.lesson_id, 0, 0) on conflict do nothing;
    update public.lesson_views set extra_views = extra_views + n where student_id = r.student_id and lesson_id = r.lesson_id;
  end if;
  return r.student_id;
end $$;
revoke execute on function public.log_lesson_view2(uuid, text), public.request_views(uuid, text), public.decide_views(uuid, boolean, int) from public, anon;
grant execute on function public.log_lesson_view2(uuid, text), public.request_views(uuid, text), public.decide_views(uuid, boolean, int) to authenticated, service_role;

-- ---------------------------------------------------------------- late on a lesson: warning, parent e-mail, then on hold
alter table public.profiles add column if not exists late_hold boolean not null default false;
alter table public.profiles add column if not exists late_hold_at timestamptz;
create or replace function public.protect_late_hold() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (new.late_hold is distinct from old.late_hold or new.late_hold_at is distinct from old.late_hold_at) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;
drop trigger if exists protect_late_hold on public.profiles;
create trigger protect_late_hold before update on public.profiles for each row execute function public.protect_late_hold();
revoke execute on function public.protect_late_hold() from public, anon, authenticated;

create table if not exists public.lesson_late (
  student_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  warned_at timestamptz not null default now(),
  mailed_at timestamptz,
  held_at timestamptz,
  cleared_at timestamptz,
  cleared_by uuid references public.profiles(id) on delete set null,
  primary key (student_id, lesson_id)
);
create index if not exists lesson_late_open on public.lesson_late (student_id) where cleared_at is null;
alter table public.lesson_late enable row level security;
drop policy if exists ll_read on public.lesson_late;
create policy ll_read on public.lesson_late for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.is_manager()
    or public.owns_subject((select l.subject_id from public.lessons l where l.id = lesson_id)));
grant select on public.lesson_late to authenticated;
grant all on public.lesson_late to service_role;

-- Look for students late on a lesson (deadline passed, not watched to the end). Nothing runs in the background:
-- the student's own pages call it for him, and the daily job calls it for everyone (as the server).
-- A new late lesson gives a warning; after the grace hours the account goes on hold until the staff reopen it.
-- Returns what is new, so the site can send the notification and the parent e-mail.
drop function if exists public.late_scan(uuid);
create or replace function public.late_scan(p_student uuid default null)
returns table (student_id uuid, lesson_id uuid, step text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare g int := coalesce((select late_grace_hours from public.fun_settings where id), 24);
begin
  if auth.uid() is not null and (p_student is null or p_student <> auth.uid()) then return; end if;
  perform set_config('app.late', '1', true);
  return query
  with due as (
    select p.id sid, l.id lid
    from public.lessons l
    join public.subjects s on s.id = l.subject_id and s.published
    join public.subscriptions sub on sub.subject_id = l.subject_id and now() between sub.starts_at and sub.ends_at
      and sub.starts_at <= l.watch_by - interval '1 day'
    join public.profiles p on p.id = sub.student_id and p.role = 'student' and not p.blocked and not p.is_test
      and coalesce(p.approval, 'approved') = 'approved'
    where l.watch_by is not null and l.watch_by < now() and l.watch_by > now() - interval '60 days'
      and (p_student is null or p.id = p_student)
      and not exists (select 1 from public.lesson_views v where v.student_id = p.id and v.lesson_id = l.id and v.done_at is not null)
      and not exists (select 1 from public.access_overrides o where o.student_id = p.id and o.lesson_id = l.id and o.state = 'locked')
  ), warned as (
    insert into public.lesson_late (student_id, lesson_id)
    select distinct sid, lid from due
    on conflict do nothing
    returning student_id, lesson_id
  ), held as (
    update public.lesson_late x set held_at = now()
    from due d
    where x.student_id = d.sid and x.lesson_id = d.lid and x.cleared_at is null and x.held_at is null
      and x.warned_at < now() - make_interval(hours => g)
    returning x.student_id, x.lesson_id
  ), hold_profiles as (
    update public.profiles p set late_hold = true, late_hold_at = now()
    where p.id in (select student_id from held) and not p.late_hold
    returning p.id
  )
  select w.student_id, w.lesson_id, 'warn'::text from warned w
  union all
  select h.student_id, h.lesson_id, 'hold'::text from held h;
end $$;

-- mark the parent e-mail sent (the server calls it after sending)
create or replace function public.late_mailed(p_student uuid, p_lesson uuid) returns void
language sql security definer set search_path = public as $$
  update public.lesson_late set mailed_at = now() where student_id = p_student and lesson_id = p_lesson
$$;

-- the staff reopen a held account: every late lesson of his is forgiven (the deadline will not count again)
create or replace function public.late_clear(p_student uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.manager_can('students') or (public.is_teacher() and exists (
      select 1 from public.lesson_late x join public.lessons l on l.id = x.lesson_id
      where x.student_id = p_student and public.owns_subject(l.subject_id)))) then
    raise exception 'not allowed';
  end if;
  update public.lesson_late set cleared_at = now(), cleared_by = auth.uid(), held_at = coalesce(held_at, now())
    where student_id = p_student and cleared_at is null;
  perform set_config('app.late', '1', true);
  update public.profiles set late_hold = false, late_hold_at = null where id = p_student;
end $$;
-- the trigger lets the server-side function change late_hold (auth.uid() is the staff member here)
create or replace function public.protect_late_hold() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(current_setting('app.late', true), '') <> '1'
     and (new.late_hold is distinct from old.late_hold or new.late_hold_at is distinct from old.late_hold_at) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;
revoke execute on function public.late_scan(uuid), public.late_mailed(uuid, uuid), public.late_clear(uuid) from public, anon;
grant execute on function public.late_scan(uuid), public.late_clear(uuid) to authenticated, service_role;
revoke execute on function public.late_mailed(uuid, uuid) from authenticated;
grant execute on function public.late_mailed(uuid, uuid) to service_role;

-- ---------------------------------------------------------------- BoUdy Quest: the free game goes on until the visitor leaves
-- A visitor (no course, no pass) plays without questions. He has a few lives: a fall starts the same level again,
-- the last life (or the Leave button) ends the free game. No level limit any more.
alter table public.quest_state add column if not exists trial_lives int not null default 0;

create or replace function public.quest_begin(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; mem boolean := public.quest_member(); lives int := coalesce((select trial_lives from public.fun_settings where id), 3);
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  insert into public.quest_state (student_id, world) values (auth.uid(), p_world) on conflict do nothing;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not mem then
    if st.in_run and st.trial then
      -- back in the free game (page reloaded): go on from the start of the same level
      update public.quest_state set level_started_at = now(), doors = 0, question_id = null, deadline = null, updated_at = now()
        where student_id = auth.uid() and world = p_world returning * into st;
    else
      if p_world <> public.quest_academy() or st.free_runs > 0 or st.runs > 0 then raise exception 'trial used'; end if;
      update public.quest_state set in_run = true, trial = true, trial_lives = lives, level = 1, level_started_at = now(), doors = 0,
          question_id = null, deadline = null, score = 0, level_score = 0, free_runs = free_runs + 1, updated_at = now()
        where student_id = auth.uid() and world = p_world
        returning * into st;
    end if;
  else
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

-- the level is done: on to the next one (the free game has no level limit now)
create or replace function public.quest_clear(p_world uuid, p_level int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run or st.level <> p_level or st.question_id is not null then raise exception 'not playing'; end if;
  if now() < st.level_started_at + interval '4 seconds' then raise exception 'too fast'; end if;
  if not st.trial and st.doors < 1 and exists (select 1 from public.quest_pool(p_world)) then raise exception 'no door'; end if;
  update public.quest_state set level = least(level + 1, 100000),
      best = case when trial then best else greatest(best, level) end,
      best_at = case when not trial and level > best then now() else best_at end,
      level_started_at = now(), doors = 0, level_score = score, updated_at = now()
    where student_id = auth.uid() and world = p_world
    returning * into st;
  return jsonb_build_object('level', st.level, 'best', st.best, 'score', st.score, 'points', 0, 'trial', st.trial);
end $$;

-- a fall. In the free game a life is used and the same level starts again; the last life ends the free game.
create or replace function public.quest_lose(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; was boolean;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if found and st.in_run and st.trial and st.trial_lives > 1 then
    update public.quest_state set trial_lives = trial_lives - 1, level_started_at = now(), doors = 0, question_id = null,
        deadline = null, updated_at = now()
      where student_id = auth.uid() and world = p_world returning * into st;
    return jsonb_build_object('level', st.level, 'lives', st.trial_lives, 'trial', true, 'trial_done', false,
      'best', st.best, 'best_score', st.best_score, 'score', 0, 'losses', st.losses);
  end if;
  was := coalesce(st.trial, false) and coalesce(st.in_run, false);
  perform public.quest_end(p_world);
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world;
  return jsonb_build_object('level', coalesce(st.level, 1), 'best', coalesce(st.best, 0), 'best_score', coalesce(st.best_score, 0),
    'score', coalesce(st.score, 0), 'losses', coalesce(st.losses, 0), 'trial_done', was, 'lives', 0);
end $$;

-- the visitor leaves the free game
create or replace function public.quest_leave(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare was boolean;
begin
  select trial and in_run into was from public.quest_state where student_id = auth.uid() and world = p_world;
  perform public.quest_end(p_world);
  return jsonb_build_object('left', true, 'trial_done', coalesce(was, false));
end $$;
revoke execute on function public.quest_leave(uuid) from public, anon;
grant execute on function public.quest_leave(uuid) to authenticated, service_role;

-- the answer: streaks per right answer come from the course's own number (set by its teacher), else the academy's
create or replace function public.quest_answer(p_world uuid, p_question uuid, p_pick int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; q record; late boolean; left_s numeric; pts int; per int; tch uuid; got int := 0;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run or st.trial or st.question_id is null or st.question_id is distinct from p_question then
    raise exception 'no question';
  end if;
  select * into q from public.quest_questions where id = st.question_id;
  late := now() > st.deadline + interval '3 seconds';
  if not late and p_pick is not null and p_pick = q.answer then
    left_s := greatest(0, extract(epoch from (st.deadline - now())));
    pts := 10 + round(5 * least(1, left_s / greatest(q.seconds, 1)))::int + least(greatest(st.level - 1, 0), 10);
    update public.quest_questions set right_n = right_n + 1 where id = q.id;
    per := coalesce((select quest_streaks from public.subjects where id = p_world), (select quest_points from public.fun_settings where id));
    if coalesce(per, 0) > 0 then
      tch := coalesce((select teacher_id from public.subjects where id = p_world),
        (select id from public.profiles where role = 'admin' and is_owner and not blocked order by created_at limit 1));
      insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
        values (auth.uid(), nullif(p_world, public.quest_academy()), tch, 'quest', per, md5('quest|q|' || q.id::text)::uuid)
        on conflict do nothing;
      if found then got := per; end if;
    end if;
    update public.quest_state set question_id = null, deadline = null, doors = doors + 1, score = score + pts,
        best_score = greatest(best_score, score + pts),
        best_score_level = case when score + pts > best_score then level else best_score_level end,
        best_score_at = case when score + pts > best_score then now() else best_score_at end,
        updated_at = now()
      where student_id = auth.uid() and world = p_world
      returning * into st;
    return jsonb_build_object('ok', true, 'explain', q.explain, 'points', pts, 'score', st.score, 'best_score', st.best_score, 'fun', got);
  end if;
  perform public.quest_end(p_world);
  return jsonb_build_object('ok', false, 'late', late, 'answer', q.answer, 'explain', q.explain, 'score', st.level_score, 'level', st.level);
end $$;

-- ---------------------------------------------------------------- "Invite a friend" (replaces the Sales area)
-- Every student has a link with his code. A friend who signs up with it and gets a course open earns the inviter
-- streaks (the admin sets how many). Worked out when the inviter opens his page: nothing runs in the background.
create or replace function public.invite_settle() returns int
language plpgsql security definer set search_path = public as $$
declare me record; n int := 0; w int; own uuid;
begin
  select id, student_code, role, is_test into me from public.profiles where id = auth.uid() and not blocked;
  if me.id is null or me.role <> 'student' or me.student_code is null or me.is_test then return 0; end if;
  select case when invite_on then invite_streaks else 0 end into w from public.fun_settings where id;
  if coalesce(w, 0) <= 0 then return 0; end if;
  own := (select id from public.profiles where role = 'admin' and is_owner and not blocked order by created_at limit 1);
  insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
  select me.id, null, own, 'invite', w, f.id
  from public.profiles f
  where f.ref_code = me.student_code and f.id <> me.id and f.role = 'student' and not f.is_test and not f.blocked
    and exists (select 1 from public.subscriptions s where s.student_id = f.id)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- my invite numbers: friends who signed up, friends who joined a course, streaks earned
create or replace function public.my_invites() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', p.student_code,
    'signed', (select count(*) from public.profiles f where f.ref_code = p.student_code and f.id <> p.id and f.role = 'student'),
    'joined', (select count(*) from public.profiles f where f.ref_code = p.student_code and f.id <> p.id and f.role = 'student'
               and exists (select 1 from public.subscriptions s where s.student_id = f.id)),
    'streaks', (select coalesce(sum(amount), 0) from public.fun_points x where x.student_id = p.id and x.kind = 'invite'),
    'per', (select case when invite_on then invite_streaks else 0 end from public.fun_settings where id),
    'on', (select invite_on from public.fun_settings where id))
  from public.profiles p where p.id = auth.uid() and p.role = 'student'
$$;

-- the top inviters (first name and the count of friends who joined a course)
create or replace function public.invite_board()
returns table (name text, avatar text, joined bigint, me boolean)
language sql stable security definer set search_path = public as $$
  select split_part(btrim(p.full_name), ' ', 1), p.avatar_path, count(*), p.id = auth.uid()
  from public.profiles f
  join public.profiles p on p.student_code = f.ref_code and p.id <> f.id and p.role = 'student' and not p.is_test and not p.blocked
  where f.role = 'student' and not f.is_test and f.ref_code is not null
    and exists (select 1 from public.subscriptions s where s.student_id = f.id)
    and auth.uid() is not null
  group by p.id, p.full_name, p.avatar_path
  order by count(*) desc, min(f.created_at)
  limit 10
$$;

-- the admin's list: every inviter with his friends' numbers
create or replace function public.invite_admin()
returns table (id uuid, name text, code text, phone text, signed bigint, joined bigint, streaks bigint)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.student_code, p.phone, count(f.id),
    count(f.id) filter (where exists (select 1 from public.subscriptions s where s.student_id = f.id)),
    coalesce((select sum(x.amount) from public.fun_points x where x.student_id = p.id and x.kind = 'invite'), 0)
  from public.profiles p
  join public.profiles f on f.ref_code = p.student_code and f.id <> p.id and f.role = 'student'
  where (public.is_admin() or public.manager_can('invite')) and p.role = 'student'
  group by p.id, p.full_name, p.student_code, p.phone
  order by 6 desc, 5 desc
  limit 300
$$;
revoke execute on function public.invite_settle(), public.my_invites(), public.invite_board(), public.invite_admin() from public, anon;
grant execute on function public.invite_settle(), public.my_invites(), public.invite_board(), public.invite_admin() to authenticated, service_role;

-- ---------------------------------------------------------------- Duels («تحدّي الثنائي»): two students, the same questions
-- The teacher turns duels on for his course (made for English, works for any course). A student challenges a classmate
-- by his code, or posts an open challenge any classmate can take. Both answer the same questions (from the course's
-- game question bank), each question timed on the server. Nobody sees the other's score until both have finished:
-- then the winner is shown on the course's duel wall and the win ladder, and the winner gets the course's duel streaks.
create table if not exists public.duels (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  a uuid not null references public.profiles(id) on delete cascade,
  b uuid references public.profiles(id) on delete cascade,
  status text not null default 'open' check (status in ('open','live','done','declined','expired')),
  qids uuid[] not null,
  winner uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  finished_at timestamptz,
  check (b is null or b <> a)
);
create index if not exists duels_subject on public.duels (subject_id, status, created_at desc);
create index if not exists duels_a on public.duels (a, created_at desc);
create index if not exists duels_b on public.duels (b, created_at desc);
create table if not exists public.duel_sides (
  duel_id uuid not null references public.duels(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  idx int not null default 0,
  deadline timestamptz,
  shown_at timestamptz,
  right_n int not null default 0,
  score int not null default 0,
  ms bigint not null default 0,
  done_at timestamptz,
  primary key (duel_id, student_id)
);
alter table public.duels enable row level security;
alter table public.duel_sides enable row level security;
drop policy if exists du_staff on public.duels;
create policy du_staff on public.duels for select to authenticated using (public.owns_subject(subject_id));
revoke all on public.duels, public.duel_sides from anon;
grant select on public.duels to authenticated;
grant all on public.duels, public.duel_sides to service_role;

create or replace function public.duel_student_ok(p_subject uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.duels_on from public.subjects s where s.id = p_subject), false)
    and exists (select 1 from public.profiles p where p.id = p_student and p.role = 'student' and not p.blocked
                and coalesce(p.approval, 'approved') = 'approved' and not p.late_hold)
    -- the same rule as has_subject_access (which only answers for the signed-in student himself)
    and coalesce((select o.state in ('open','all') from public.access_overrides o
                  where o.student_id = p_student and o.subject_id = p_subject and o.lesson_id is null),
                 exists (select 1 from public.subscriptions x where x.student_id = p_student and x.subject_id = p_subject
                         and now() between x.starts_at and x.ends_at))
$$;

-- close duels whose day is over: an open one expires, a live one is decided on what was answered
create or replace function public.duel_settle(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d record; sa record; sb record; w uuid; pts int;
begin
  select * into d from public.duels where id = p_id for update;
  if not found or d.status not in ('open','live') then return; end if;
  if d.status = 'open' then
    if now() > d.expires_at then update public.duels set status = 'expired' where id = p_id; end if;
    return;
  end if;
  select * into sa from public.duel_sides where duel_id = p_id and student_id = d.a;
  select * into sb from public.duel_sides where duel_id = p_id and student_id = d.b;
  if not (sa.done_at is not null and sb.done_at is not null) and now() <= d.expires_at then return; end if;
  if coalesce(sa.score, 0) > coalesce(sb.score, 0) then w := d.a;
  elsif coalesce(sb.score, 0) > coalesce(sa.score, 0) then w := d.b;
  elsif coalesce(sa.score, 0) > 0 and sa.done_at is not null and sb.done_at is not null then
    w := case when sa.ms < sb.ms then d.a when sb.ms < sa.ms then d.b else null end;
  end if;
  update public.duels set status = 'done', winner = w, finished_at = now() where id = p_id;
  select duel_streaks into pts from public.subjects where id = d.subject_id;
  if w is not null and coalesce(pts, 0) > 0 then
    insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
      values (w, d.subject_id, (select teacher_id from public.subjects where id = d.subject_id), 'duel', pts, d.id)
      on conflict do nothing;
  end if;
end $$;

-- challenge a classmate (by his student code) or post an open challenge (no code)
create or replace function public.duel_create(p_subject uuid, p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare opp uuid; q uuid[]; nid uuid; c text := upper(nullif(btrim(coalesce(p_code, '')), ''));
begin
  if not public.duel_student_ok(p_subject, auth.uid()) then raise exception 'not allowed'; end if;
  if (select count(*) from public.duels where a = auth.uid() and status = 'open' and expires_at > now()) >= 5 then
    raise exception 'too many';
  end if;
  if c is not null then
    select id into opp from public.profiles where student_code = c;
    if opp is null or opp = auth.uid() or not public.duel_student_ok(p_subject, opp) then raise exception 'no classmate'; end if;
  end if;
  select array_agg(id) into q from (select id from public.quest_questions where subject_id = p_subject and active
    order by random() limit 10) x;
  if coalesce(cardinality(q), 0) < 5 then raise exception 'few questions'; end if;
  insert into public.duels (subject_id, a, b, qids) values (p_subject, auth.uid(), opp, q) returning id into nid;
  insert into public.duel_sides (duel_id, student_id) values (nid, auth.uid());
  return nid;
end $$;

create or replace function public.duel_accept(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d record;
begin
  perform public.duel_settle(p_id);
  select * into d from public.duels where id = p_id for update;
  if not found or d.status <> 'open' or d.a = auth.uid() or (d.b is not null and d.b <> auth.uid()) then raise exception 'not open'; end if;
  if not public.duel_student_ok(d.subject_id, auth.uid()) then raise exception 'not allowed'; end if;
  update public.duels set b = auth.uid(), status = 'live', expires_at = greatest(expires_at, now() + interval '24 hours') where id = p_id;
  insert into public.duel_sides (duel_id, student_id) values (p_id, auth.uid()) on conflict do nothing;
end $$;

create or replace function public.duel_decline(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.duels set status = 'declined', finished_at = now()
    where id = p_id and status = 'open' and (b = auth.uid() or a = auth.uid());
end $$;

-- the next question for me (the same one again until it is answered or its time is up)
create or replace function public.duel_next(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record; s record; q record; n int;
begin
  perform public.duel_settle(p_id);
  select * into d from public.duels where id = p_id;
  if not found or auth.uid() not in (d.a, coalesce(d.b, d.a)) then raise exception 'not yours'; end if;
  if d.status not in ('open','live') or (auth.uid() = d.b and d.status <> 'live') then return jsonb_build_object('over', true); end if;
  select * into s from public.duel_sides where duel_id = p_id and student_id = auth.uid() for update;
  if not found then raise exception 'not yours'; end if;
  n := cardinality(d.qids);
  if s.done_at is not null then return jsonb_build_object('done', true, 'score', s.score, 'right', s.right_n, 'total', n); end if;
  if s.deadline is not null and now() > s.deadline + interval '2 seconds' then
    -- time is up on this one: it counts as wrong
    update public.duel_sides set idx = idx + 1, deadline = null, ms = ms + extract(epoch from (now() - shown_at)) * 1000,
        done_at = case when idx + 1 >= n then now() else null end
      where duel_id = p_id and student_id = auth.uid() returning * into s;
    if s.done_at is not null then perform public.duel_settle(p_id); return jsonb_build_object('done', true, 'score', s.score, 'right', s.right_n, 'total', n); end if;
  end if;
  select * into q from public.quest_questions where id = d.qids[s.idx + 1];
  if q.id is null then
    update public.duel_sides set idx = idx + 1, deadline = null, done_at = case when idx + 1 >= n then now() else null end
      where duel_id = p_id and student_id = auth.uid();
    return public.duel_next(p_id);
  end if;
  if s.deadline is null then
    update public.duel_sides set deadline = now() + make_interval(secs => least(q.seconds, 40)), shown_at = now()
      where duel_id = p_id and student_id = auth.uid() returning * into s;
  end if;
  return jsonb_build_object('index', s.idx, 'total', n, 'score', s.score,
    'question', jsonb_build_object('q', q.question, 'options', q.options, 'img', q.image),
    'seconds', greatest(1, ceil(extract(epoch from (s.deadline - now()))))::int, 'full', least(q.seconds, 40));
end $$;

create or replace function public.duel_answer(p_id uuid, p_index int, p_pick int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record; s record; q record; ok boolean; pts int := 0; n int; took numeric;
begin
  select * into d from public.duels where id = p_id;
  if not found or d.status not in ('open','live') then raise exception 'over'; end if;
  select * into s from public.duel_sides where duel_id = p_id and student_id = auth.uid() for update;
  if not found or s.done_at is not null or s.deadline is null or s.idx <> p_index then raise exception 'no question'; end if;
  n := cardinality(d.qids);
  select * into q from public.quest_questions where id = d.qids[s.idx + 1];
  took := greatest(0, extract(epoch from (now() - s.shown_at)));
  ok := now() <= s.deadline + interval '2 seconds' and p_pick is not null and p_pick = q.answer;
  if ok then
    pts := 100 + round(50 * greatest(0, 1 - took / greatest(least(q.seconds, 40), 1)))::int;
  end if;
  update public.duel_sides set idx = idx + 1, deadline = null, score = score + pts, right_n = right_n + case when ok then 1 else 0 end,
      ms = ms + (took * 1000)::bigint, done_at = case when idx + 1 >= n then now() else null end
    where duel_id = p_id and student_id = auth.uid() returning * into s;
  if s.done_at is not null then perform public.duel_settle(p_id); end if;
  return jsonb_build_object('ok', ok, 'points', pts, 'answer', q.answer, 'explain', q.explain, 'done', s.done_at is not null,
    'score', s.score, 'right', s.right_n, 'total', n);
end $$;

-- my duels in a course, and the open challenges I can take. The other side's score stays hidden until both finish.
create or replace function public.duel_mine(p_subject uuid)
returns table (id uuid, mine boolean, other_name text, other_avatar text, status text, my_done boolean, their_done boolean,
  my_score int, their_score int, my_right int, their_right int, won boolean, total int, created_at timestamptz, expires_at timestamptz, can_take boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare x uuid;
begin
  if not public.duel_student_ok(p_subject, auth.uid()) then return; end if;
  for x in select d.id from public.duels d where d.subject_id = p_subject and d.status in ('open','live') and d.expires_at < now() loop
    perform public.duel_settle(x);
  end loop;
  return query
  select d.id, d.a = auth.uid(),
    split_part(btrim(o.full_name), ' ', 1), o.avatar_path, d.status,
    me.done_at is not null, th.done_at is not null,
    me.score, case when d.status = 'done' then th.score end,
    me.right_n, case when d.status = 'done' then th.right_n end,
    case when d.status = 'done' then d.winner = auth.uid() end,
    cardinality(d.qids), d.created_at, d.expires_at,
    d.status = 'open' and d.a <> auth.uid() and (d.b is null or d.b = auth.uid())
  from public.duels d
  left join public.profiles o on o.id = case when d.a = auth.uid() then d.b else d.a end
  left join public.duel_sides me on me.duel_id = d.id and me.student_id = auth.uid()
  left join public.duel_sides th on th.duel_id = d.id and th.student_id = case when d.a = auth.uid() then d.b else d.a end
  where d.subject_id = p_subject
    and (d.a = auth.uid() or d.b = auth.uid() or (d.status = 'open' and d.b is null and d.expires_at > now()))
    and (d.status in ('open','live') or d.created_at > now() - interval '14 days')
  order by (d.status in ('open','live')) desc, d.created_at desc
  limit 40;
end $$;

-- the course's duel wall (finished duels) and win ladder, for its students and staff
create or replace function public.duel_wall(p_subject uuid)
returns table (a_name text, b_name text, a_score int, b_score int, winner text, finished_at timestamptz)
language sql stable security definer set search_path = public as $$
  select split_part(btrim(pa.full_name), ' ', 1), split_part(btrim(pb.full_name), ' ', 1), sa.score, sb.score,
    case when d.winner = d.a then 'a' when d.winner = d.b then 'b' else null end, d.finished_at
  from public.duels d
  join public.profiles pa on pa.id = d.a join public.profiles pb on pb.id = d.b
  left join public.duel_sides sa on sa.duel_id = d.id and sa.student_id = d.a
  left join public.duel_sides sb on sb.duel_id = d.id and sb.student_id = d.b
  where d.subject_id = p_subject and d.status = 'done'
    and (public.owns_subject(p_subject) or public.duel_student_ok(p_subject, auth.uid()))
  order by d.finished_at desc
  limit 20
$$;
create or replace function public.duel_ladder(p_subject uuid)
returns table (name text, avatar text, wins bigint, played bigint, me boolean)
language sql stable security definer set search_path = public as $$
  select split_part(btrim(p.full_name), ' ', 1), p.avatar_path,
    count(*) filter (where d.winner = p.id), count(*), p.id = auth.uid()
  from public.duels d
  join public.profiles p on p.id in (d.a, d.b) and not p.is_test
  where d.subject_id = p_subject and d.status = 'done'
    and (public.owns_subject(p_subject) or public.duel_student_ok(p_subject, auth.uid()))
  group by p.id, p.full_name, p.avatar_path
  order by 3 desc, 4 asc
  limit 10
$$;
revoke execute on function public.duel_student_ok(uuid, uuid), public.duel_settle(uuid), public.duel_create(uuid, text),
  public.duel_accept(uuid), public.duel_decline(uuid), public.duel_next(uuid), public.duel_answer(uuid, int, int),
  public.duel_mine(uuid), public.duel_wall(uuid), public.duel_ladder(uuid) from public, anon;
grant execute on function public.duel_create(uuid, text), public.duel_accept(uuid), public.duel_decline(uuid), public.duel_next(uuid),
  public.duel_answer(uuid, int, int), public.duel_mine(uuid), public.duel_wall(uuid), public.duel_ladder(uuid) to authenticated, service_role;
grant execute on function public.duel_student_ok(uuid, uuid), public.duel_settle(uuid) to service_role;

-- ---------------------------------------------------------------- the admin can let an admin assistant decide print requests
drop policy if exists pr_read on public.print_requests;
create policy pr_read on public.print_requests for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or (public.is_teacher() and public.owns_subject(subject_id)) or public.manager_can('prints'));

create or replace function public.decide_print(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select subject_id into sid from public.print_requests where id = p_id;
  if sid is null then raise exception 'not found'; end if;
  if not (public.is_admin() or (public.is_teacher() and public.owns_subject(sid)) or public.manager_can('prints')) then raise exception 'not allowed'; end if;
  if p_to not in ('approved','rejected') then raise exception 'bad value'; end if;
  update public.print_requests set status = p_to, decided_by = auth.uid(), decided_at = now(), used_at = null where id = p_id;
end $$;
revoke execute on function public.decide_print(uuid, text) from public, anon;
grant execute on function public.decide_print(uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
