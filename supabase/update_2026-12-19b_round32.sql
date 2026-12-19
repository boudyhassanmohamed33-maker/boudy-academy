-- BoUdy Academy, round 32 (19 Dec 2026).
-- 1. Homework files leave the server after grading.
-- 2. Hidden students: the admin opens a course for a student for free and hides the student from teachers and the team.
-- 3. A teacher sees only their own students whose course is open on the site.
-- 4. Teachers add lesson videos and files as YouTube / Google Drive links only (no upload to the site's storage).
-- 5. «تم الاستلام»: marking a student's payment received opens the course and writes the amount for everyone to see.
-- 6. Last seen and the length of the last visit for team members and teachers; activity older than 35 days is removed daily.
-- 7. Questions inside the lesson video: up to 10 per stop, a different one on each of 3 tries.
-- 8. Reset a student's devices: clears the device list and ends their sign-ins, with a record of who did it.
--
-- 1. Homework files
-- When a grader (the admin, the course's teacher, or a scientific-team member allowed to grade) presses
-- «تم التصحيح» or «إعادة بملاحظات», the student sees the grade and notes, and the student's uploaded files for that
-- hand-in are deleted from storage by the site (right after the press, and again by the daily clean-up if that
-- failed). The hand-in itself stays: its note, grade, comments and dates. Only the files go.
-- Safe to run more than once. Runs after update_2026-12-19a_speed.sql.

-- when the files of a hand-in were removed (null = still on the server)
alter table public.lesson_submissions add column if not exists files_removed_at timestamptz;

-- the daily clean-up looks for graded hand-ins whose files are still there
create index if not exists lesson_submissions_files_due on public.lesson_submissions (reviewed_at)
  where reviewed_at is not null and files_removed_at is null;

-- 2. hidden students ----------------------------------------------------------------------------------------
-- The admin marks a student «مخفي». Nobody but the admin (and the student) reads anything about that student:
-- not teachers, not the scientific or admin team, not other students (rankings and duels). A hidden student
-- pays nothing, so openings for them add nothing to a teacher's money. Only the admin changes the mark.
alter table public.profiles add column if not exists hidden boolean not null default false;

create or replace function public.r32_keep_hidden() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() and new.hidden is distinct from old.hidden then
    raise exception 'not allowed';
  end if;
  return new;
end $$;
revoke all on function public.r32_keep_hidden() from public, anon, authenticated;
drop trigger if exists r32_keep_hidden on public.profiles;
create trigger r32_keep_hidden before update of hidden on public.profiles
  for each row execute function public.r32_keep_hidden();

-- helpers (full rights, so the rules below never loop). r32_hidden: the student is hidden.
-- r32_hide_*: the row belongs to a hidden student who is not the person asking.
create or replace function public.r32_hidden(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is not null and coalesce((select hidden from public.profiles where id = p_id), false)
$$;
create or replace function public.r32_hide_person(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is not null and p_id is distinct from auth.uid() and coalesce((select hidden from public.profiles where id = p_id), false)
$$;
create or replace function public.r32_hide_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.hidden and s.id is distinct from auth.uid() from public.chats c join public.profiles s on s.id = c.student_id where c.id = p_chat), false)
$$;
create or replace function public.r32_hide_attempt(p_attempt uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.hidden and s.id is distinct from auth.uid() from public.exam_attempts a join public.profiles s on s.id = a.student_id where a.id = p_attempt), false)
$$;
create or replace function public.r32_hide_question(p_question uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.hidden and s.id is distinct from auth.uid() from public.questions q join public.profiles s on s.id = q.student_id where q.id = p_question), false)
$$;
-- is any student hidden at all? (when none is, the rules below cost nothing)
create index if not exists profiles_hidden on public.profiles (id) where hidden;
create or replace function public.r32_any_hidden() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where hidden)
$$;
revoke all on function public.r32_any_hidden() from public, anon;
grant execute on function public.r32_any_hidden() to authenticated, service_role;
revoke all on function public.r32_hidden(uuid) from public, anon;
revoke all on function public.r32_hide_person(uuid) from public, anon;
revoke all on function public.r32_hide_chat(uuid) from public, anon;
revoke all on function public.r32_hide_attempt(uuid) from public, anon;
revoke all on function public.r32_hide_question(uuid) from public, anon;
grant execute on function public.r32_hidden(uuid) to authenticated, service_role;
grant execute on function public.r32_hide_person(uuid) to authenticated, service_role;
grant execute on function public.r32_hide_chat(uuid) to authenticated, service_role;
grant execute on function public.r32_hide_attempt(uuid) to authenticated, service_role;
grant execute on function public.r32_hide_question(uuid) to authenticated, service_role;

-- a "restrictive" read rule on every table that names a student. It only removes rows of hidden students,
-- and never for the admin or the student themselves.
do $$
declare t record; cond text;
begin
  for t in
    select cl.relname as tab from pg_class cl join pg_namespace n on n.oid = cl.relnamespace
    where n.nspname = 'public' and cl.relkind = 'r'
  loop
    cond := null;
    if t.tab = 'profiles' then
      cond := 'not hidden or id = (select auth.uid())';
    elsif t.tab in ('chat_messages', 'chat_waits') then
      cond := 'not public.r32_hide_chat(chat_id)';
    elsif t.tab = 'exam_responses' then
      cond := 'not public.r32_hide_attempt(attempt_id)';
    elsif t.tab = 'answers' then
      cond := 'not public.r32_hide_question(question_id)';
    elsif t.tab = 'duels' then
      cond := 'not public.r32_hide_person(a) and not public.r32_hide_person(b)';
    elsif exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t.tab and column_name = 'student_id') then
      cond := 'not public.r32_hide_person(student_id)';
    end if;
    if cond is not null then
      execute format('drop policy if exists r32_hide_hidden on public.%I', t.tab);
      execute format('create policy r32_hide_hidden on public.%I as restrictive for select to authenticated using ((select public.is_admin()) or (select public.r32_any_hidden()) is not true or (%s))', t.tab, cond);
    end if;
  end loop;
end $$;

-- lists and counts made inside the database (they skip the read rules, so they filter themselves)
CREATE OR REPLACE FUNCTION public.fun_board(p_subject uuid)
 RETURNS TABLE(rank bigint, label text, points bigint, me boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  with w as (
    select p.student_id, sum(p.amount) pts from public.fun_points p
    join public.profiles s on s.id = p.student_id and s.role = 'student' and not s.is_test and not s.hidden
    where p.subject_id = p_subject and p.amount > 0 and p.created_at >= public.fun_week_start()
    group by p.student_id),
  r as (select student_id, pts, rank() over (order by pts desc) rk from w)
  select r.rk, case when (select show_names from public.fun_settings where id)
      then coalesce(nullif(split_part(btrim(pr.full_name), ' ', 1), ''), pr.student_code) else pr.student_code end,
    r.pts, r.student_id = auth.uid()
  from r join public.profiles pr on pr.id = r.student_id
  where auth.uid() is not null and (r.rk <= 10 or r.student_id = auth.uid())
  order by r.rk, r.pts desc
  limit 11
$fn$;

CREATE OR REPLACE FUNCTION public.quest_board(p_world uuid)
 RETURNS TABLE(rank bigint, label text, score integer, best integer, me boolean, avatar text, rival boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
#variable_conflict use_column
begin
  if not public.quest_world_ok(p_world) then return; end if;
  perform public.quest_rival_tick(p_world);
  return query
  with me as (select university_id from public.profiles where id = auth.uid()),
  all_rows as (
    select st.student_id id, st.best_score sc, st.best bl, st.best_score_at t1, st.best_at t2, false rv,
      coalesce(nullif(btrim(pr.student_code), ''), '—') lbl, pr.avatar_path av
    from public.quest_state st join public.profiles pr on pr.id = st.student_id and pr.role = 'student' and not pr.is_test and not pr.hidden
    where st.world = p_world and st.runs > 0 and pr.university_id is not distinct from (select university_id from me)
    union all
    select q.id, q.score, 0, q.stepped_at, q.created_at, true, btrim(q.code), q.avatar_path
    from public.quest_rivals q where q.world = p_world and q.active),
  r as (select a.*, row_number() over (order by a.sc desc, a.bl desc, a.t1 nulls last, a.t2 nulls last, a.id) rk from all_rows a)
  select r.rk, r.lbl, r.sc, r.bl, (not r.rv and r.id = auth.uid()), r.av, r.rv
  from r
  where r.rk <= 300 or r.rv or r.id = auth.uid()
  order by r.rk
  limit 303;
end $fn$;

CREATE OR REPLACE FUNCTION public.quest_top()
 RETURNS TABLE(world uuid, student_id uuid, name text, code text, track text, score integer, best integer, runs integer, losses integer, avatar text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select x.world, x.student_id, x.full_name, x.student_code, x.track, x.best_score, x.best, x.runs, x.losses, x.avatar_path from (
    select st.world, st.student_id, p.full_name, p.student_code, coalesce(u.short, u.name) track, st.best_score, st.best, st.runs, st.losses, p.avatar_path,
      row_number() over (partition by st.world order by st.best_score desc, st.best desc, st.best_score_at nulls last, st.student_id) rn
    from public.quest_state st join public.profiles p on p.id = st.student_id and not p.is_test and (not p.hidden or public.is_admin())
    left join public.universities u on u.id = p.university_id
    where st.runs > 0 and (public.is_admin() or (st.world <> public.quest_academy() and public.owns_subject(st.world)))) x
  where x.rn <= 50
  order by x.world, x.best_score desc, x.best desc
$fn$;

CREATE OR REPLACE FUNCTION public.quest_watch()
 RETURNS TABLE(world uuid, rank bigint, code text, name text, track text, score integer, best integer, runs integer, streaks bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select x.world, x.rn, x.student_code, x.full_name, x.track, x.best_score, x.best, x.runs,
    coalesce((select sum(f.amount) from public.fun_points f where f.student_id = x.student_id and f.kind = 'quest'
              and f.subject_id is not distinct from nullif(x.world, public.quest_academy())), 0)
  from (
    select st.world, st.student_id, p.full_name, p.student_code, coalesce(u.short, u.name) track, st.best_score, st.best, st.runs,
      row_number() over (partition by st.world order by st.best_score desc, st.best desc, st.best_score_at nulls last, st.student_id) rn
    from public.quest_state st join public.profiles p on p.id = st.student_id and p.role = 'student' and not p.is_test and (not p.hidden or public.is_admin())
    left join public.universities u on u.id = p.university_id
    where st.runs > 0) x
  where x.rn <= 100 and (public.is_admin() or public.is_manager())
  order by x.world, x.rn
$fn$;

CREATE OR REPLACE FUNCTION public.quest_place(p_world uuid, p_place integer)
 RETURNS TABLE(student_id uuid, code text, score integer, avatar text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select x.student_id, x.code, x.best_score, x.avatar_path from (
    select st.student_id, coalesce(nullif(btrim(p.student_code), ''), '—') code, st.best_score, p.avatar_path,
      row_number() over (order by st.best_score desc, st.best desc, st.best_score_at nulls last, st.best_at nulls last, st.student_id) rn
    from public.quest_state st
    join public.profiles p on p.id = st.student_id and p.role = 'student' and not p.is_test and not p.blocked and not p.hidden
    where st.world = p_world and st.runs > 0 and st.best_score > 0
      and public.quest_enrolled(st.student_id, case when p_world = public.quest_academy() then null else p_world end)) x
  where x.rn = p_place
$fn$;

CREATE OR REPLACE FUNCTION public.quest_leader(p_world uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select coalesce(max(st.best_score), 0) from public.quest_state st
    join public.profiles s on s.id = st.student_id and s.role = 'student' and not s.is_test and not s.hidden
  where st.world = p_world and st.runs > 0
$fn$;

CREATE OR REPLACE FUNCTION public.duel_ladder(p_subject uuid)
 RETURNS TABLE(name text, avatar text, wins bigint, played bigint, me boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select split_part(btrim(p.full_name), ' ', 1), p.avatar_path,
    count(*) filter (where d.winner = p.id), count(*), p.id = auth.uid()
  from public.duels d
  join public.profiles p on p.id in (d.a, d.b) and not p.is_test and not p.hidden
  where d.subject_id = p_subject and d.status = 'done'
    and (public.owns_subject(p_subject) or public.duel_student_ok(p_subject, auth.uid()))
  group by p.id, p.full_name, p.avatar_path
  order by 3 desc, 4 asc
  limit 10
$fn$;

CREATE OR REPLACE FUNCTION public.duel_wall(p_subject uuid)
 RETURNS TABLE(a_name text, b_name text, a_score integer, b_score integer, winner text, finished_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select split_part(btrim(pa.full_name), ' ', 1), split_part(btrim(pb.full_name), ' ', 1), sa.score, sb.score,
    case when d.winner = d.a then 'a' when d.winner = d.b then 'b' else null end, d.finished_at
  from public.duels d
  join public.profiles pa on pa.id = d.a join public.profiles pb on pb.id = d.b
  left join public.duel_sides sa on sa.duel_id = d.id and sa.student_id = d.a
  left join public.duel_sides sb on sb.duel_id = d.id and sb.student_id = d.b
  where d.subject_id = p_subject and d.status = 'done' and not pa.hidden and not pb.hidden
    and (public.owns_subject(p_subject) or public.duel_student_ok(p_subject, auth.uid()))
  order by d.finished_at desc
  limit 20
$fn$;

CREATE OR REPLACE FUNCTION public.invite_board()
 RETURNS TABLE(name text, avatar text, joined bigint, me boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select split_part(btrim(p.full_name), ' ', 1), p.avatar_path, count(*), p.id = auth.uid()
  from public.profiles f
  join public.profiles p on p.student_code = f.ref_code and p.id <> f.id and p.role = 'student' and not p.is_test and not p.blocked and not p.hidden
  where f.role = 'student' and not f.is_test and not f.hidden and f.ref_code is not null
    and public.r31_course_opened(f.id)
    and auth.uid() is not null
  group by p.id, p.full_name, p.avatar_path
  order by count(*) desc, min(f.created_at)
  limit 10
$fn$;

CREATE OR REPLACE FUNCTION public.fun_requests()
 RETURNS TABLE(id uuid, prize_title text, teacher_id uuid, teacher_name text, student_id uuid, student_name text, student_code text, cost integer, status text, note text, created_at timestamp with time zone, decided_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select r.id, r.prize_title, r.teacher_id, t.full_name, r.student_id, s.full_name, s.student_code, r.cost, r.status, r.note, r.created_at, r.decided_at
  from public.fun_redeems r join public.profiles s on s.id = r.student_id left join public.profiles t on t.id = r.teacher_id
  where public.is_admin() or (r.teacher_id = auth.uid() and public.is_teacher() and not s.hidden)
  order by (r.status = 'waiting') desc, r.created_at desc
  limit 300
$fn$;

CREATE OR REPLACE FUNCTION public.academy_message_people(p_message uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select student_id from public.academy_inbox where message_id = p_message and (public.is_admin() or not public.r32_hidden(student_id))
$fn$;

CREATE OR REPLACE FUNCTION public.staff_alerts()
 RETURNS TABLE(waiting bigint, late bigint, oldest timestamp with time zone, newest timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select count(*), count(*) filter (where c.waiting_since < now() - make_interval(mins => (select late_minutes from public.assistant_pay_rules where id))),
    min(c.waiting_since), max(c.waiting_since)
  from public.chats c
  where c.status = 'open' and c.waiting_since is not null and auth.uid() is not null
    and public.staff_can_chat(auth.uid(), c.subject_id)
    and (public.is_admin() or not public.r32_hidden(c.student_id))
    and (coalesce((select role from public.profiles where id = auth.uid()), '') <> 'assistant' or public.on_shift(auth.uid()))
    -- test students' questions only alert test team accounts, and the other way round
    and coalesce((select s.is_test from public.profiles s where s.id = c.student_id), false)
        = coalesce((select m.is_test from public.profiles m where m.id = auth.uid()), false)
$fn$;

CREATE OR REPLACE FUNCTION public.push_chat_staff(p_chat uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select p.id from public.profiles p
  where p.role in ('admin','teacher','assistant','manager') and not p.blocked
    and public.chat_visible_to_staff(p.id, p_chat)
    and (p.role = 'admin' or not public.r32_hidden((select c.student_id from public.chats c where c.id = p_chat)))
$fn$;

CREATE OR REPLACE FUNCTION public.fun_lesson_stats(p_lesson uuid)
 RETURNS TABLE(activity_id uuid, answered bigint, correct_n bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select a.id, count(t.student_id), count(t.student_id) filter (where t.correct)
  from public.fun_activities a left join public.fun_attempts t on t.activity_id = a.id
    and (public.is_admin() or not public.r32_hidden(t.student_id))
  where a.lesson_id = p_lesson and public.owns_subject(a.subject_id)
  group by a.id
$fn$;

CREATE OR REPLACE FUNCTION public.record_access_sale(p_student uuid, p_subject uuid, p_kind text, p_item uuid, p_title text, p_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
declare v_role text; v_teacher uuid; v_coll text;
begin
  if p_price is null or p_price <= 0 then return; end if;
  -- only openings by the admin or a teacher (not codes, not the system)
  select role into v_role from public.profiles where id = auth.uid() and not blocked;
  if v_role is null or v_role not in ('admin','teacher') then return; end if;
  if exists (select 1 from public.profiles where id = p_student and (is_test or hidden or role <> 'student')) then return; end if;
  if v_role = 'teacher' then
    v_teacher := auth.uid(); v_coll := 'teacher';
  else
    v_coll := 'academy';
    select s.teacher_id into v_teacher from public.subjects s join public.profiles p on p.id = s.teacher_id and p.role = 'teacher'
      where s.id = p_subject;
    if v_teacher is null then
      select ss.staff_id into v_teacher from public.staff_subjects ss join public.profiles p on p.id = ss.staff_id and p.role = 'teacher'
        where ss.subject_id = p_subject order by ss.created_at, ss.staff_id limit 1;
    end if;
  end if;
  if v_teacher is null then return; end if; -- a course of the academy itself: nothing to share
  insert into public.access_sales (student_id, subject_id, item_kind, item_id, title, teacher_id, price, teacher_percent, collector, opened_by)
    values (p_student, p_subject, p_kind, p_item, left(p_title, 200), v_teacher, round(p_price, 2),
            public.teacher_percent_now(v_teacher, p_subject), v_coll, auth.uid())
    on conflict on constraint access_sales_once do nothing;
end $fn$;

CREATE OR REPLACE FUNCTION public.staff_sees_student(p_student uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  select public.is_staff() and case
    when (select role from public.profiles where id = auth.uid()) = 'teacher' then
      -- round 32: a teacher sees only his students whose course (or a lesson of it) is open on the site
         exists (select 1 from public.access_overrides o where o.student_id = p_student and o.state in ('open','all')
                   and public.staff_has_subject(auth.uid(), o.subject_id)
                   and not exists (select 1 from public.access_overrides x where x.student_id = p_student and x.subject_id = o.subject_id
                                     and x.lesson_id is null and x.state = 'locked'))
      or exists (select 1 from public.subscriptions s where s.student_id = p_student and now() between s.starts_at and s.ends_at
                   and public.staff_has_subject(auth.uid(), s.subject_id))
    else (
       exists (select 1 from public.access_overrides o where o.student_id = p_student and public.staff_has_subject(auth.uid(), o.subject_id))
    or exists (select 1 from public.subscriptions s where s.student_id = p_student and public.staff_has_subject(auth.uid(), s.subject_id))
    or exists (select 1 from public.payments y where y.student_id = p_student and public.staff_has_subject(auth.uid(), y.subject_id))
    or exists (select 1 from public.chats c where c.student_id = p_student and public.chat_visible_to_staff(auth.uid(), c.id))
    or exists (select 1 from public.exam_attempts t join public.exams e on e.id = t.exam_id
               where t.student_id = p_student and (public.staff_has_subject(auth.uid(), e.subject_id) or public.staff_can('grade', e.subject_id))))
    end
$fn$;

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
    and (public.is_admin() or not p.hidden)
    and not exists (select 1 from public.access_overrides l where l.student_id = x.student_id
      and l.subject_id = x.subject_id and l.lesson_id is null and l.state = 'locked')
$$;
grant execute on function public.academy_audience() to authenticated;

create or replace function public.my_access_requests_waiting() returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.access_requests q
  where q.status = 'new' and (public.is_admin() or public.is_manager()
    -- round 32: a teacher counts requests only when they collect the money themselves (otherwise the admin opens)
    or (public.owns_subject(q.subject_id) and exists (select 1 from public.teacher_terms tt where tt.staff_id = auth.uid() and tt.collects_self)))
    and not (public.r31_mgr_real() and public.r31_is_test(q.student_id))
    and (public.is_admin() or not public.r32_hidden(q.student_id))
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
    and not (f.is_test and public.r31_mgr_real()) and (public.is_admin() or not f.hidden)
  where (public.is_admin() or public.manager_can('invite')) and p.role = 'student'
    and not (p.is_test and public.r31_mgr_real()) and (public.is_admin() or not p.hidden)
  group by p.id, p.full_name, p.student_code, p.phone
  order by 6 desc, 5 desc
  limit 300
$$;
grant execute on function public.invite_admin() to authenticated;

-- 3. teachers: see only their own students whose course is open on the site (staff_sees_student above).

-- 4. lesson files: only the admin uploads to the site's own storage; teachers add YouTube / Google Drive links.
drop policy if exists content_staff_ins on storage.objects;
drop policy if exists content_staff_upd on storage.objects;
create policy content_staff_ins on storage.objects for insert to authenticated with check (bucket_id = 'content' and (select public.is_admin()));
create policy content_staff_upd on storage.objects for update to authenticated using (bucket_id = 'content' and (select public.is_admin()));

-- an uploaded file can be set on a lesson, review, material or item by the admin only (links are unchanged)
create or replace function public.r32_admin_files() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_new text; v_old text; k text;
begin
  if (select auth.uid()) is null or public.is_admin() then return new; end if;
  foreach k in array tg_argv loop
    v_new := to_jsonb(new) ->> k;
    v_old := case when tg_op = 'UPDATE' then to_jsonb(old) ->> k else null end;
    if v_new is not null and v_new is distinct from v_old then raise exception 'uploads are for the admin only'; end if;
  end loop;
  return new;
end $$;
revoke all on function public.r32_admin_files() from public, anon, authenticated;
drop trigger if exists r32_admin_files on public.lessons;
create trigger r32_admin_files before insert or update on public.lessons
  for each row execute function public.r32_admin_files('pdf_path', 'solution_path', 'bunny_video_id');
drop trigger if exists r32_admin_files on public.reviews;
create trigger r32_admin_files before insert or update on public.reviews
  for each row execute function public.r32_admin_files('pdf_path', 'bunny_video_id');
drop trigger if exists r32_admin_files on public.materials;
create trigger r32_admin_files before insert or update on public.materials
  for each row execute function public.r32_admin_files('file_path');
drop trigger if exists r32_admin_files on public.content_items;
create trigger r32_admin_files before insert or update on public.content_items
  for each row execute function public.r32_admin_files('file_path');


-- 5. «تم الاستلام»: the admin, or an admin-team member allowed to handle access requests, marks a student's
--    payment for a request as received. In one step: the course is opened (all its lessons; a lesson or review
--    request opens that item), the amount is written in the sales log (so the teacher sees the student paid X,
--    the teacher's net share and the academy's net share), and the student sees "you paid X" on their profile.
--    The site cannot check an InstaPay transfer itself: this press is the confirmation.
create or replace function public.confirm_payment(p_request uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = public as $$
declare q record; v_teacher uuid; v_kind text; v_item uuid; v_title text; v_prev numeric; v_price numeric; v_total numeric; v_paid numeric;
begin
  if not (public.is_admin() or public.manager_can('requests')) then raise exception 'not allowed'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'bad amount'; end if;
  select r.*, s.name subject_name, s.teacher_id owner into q
    from public.access_requests r join public.subjects s on s.id = r.subject_id where r.id = p_request for update of r;
  if q.id is null then raise exception 'not found'; end if;
  if exists (select 1 from public.profiles where id = q.student_id and (hidden or is_test or role <> 'student')) then
    raise exception 'not a paying student';
  end if;
  -- what this payment is for, and what was already received for it (payments can come in parts)
  if q.lesson_id is null and q.review_id is null then v_kind := 'course'; v_item := q.subject_id;
  elsif q.lesson_id is not null then v_kind := 'lesson'; v_item := q.lesson_id;
  else v_kind := 'review'; v_item := q.review_id; end if;
  select price into v_prev from public.access_sales where student_id = q.student_id and item_kind = v_kind and item_id = v_item;
  -- open what was asked for
  if q.lesson_id is null and q.review_id is null then
    delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id is null;
    insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, null, 'all');
    v_kind := 'course'; v_item := q.subject_id; v_title := q.subject_name;
  else
    if not exists (select 1 from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id
                     and lesson_id is null and state in ('open','all')) then
      delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id is null;
      insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, null, 'open');
    end if;
    if q.lesson_id is not null then
      delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id = q.lesson_id;
      insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, q.lesson_id, 'open');
      v_kind := 'lesson'; v_item := q.lesson_id; select title into v_title from public.lessons where id = q.lesson_id;
    else
      insert into public.review_access (student_id, review_id, state) values (q.student_id, q.review_id, 'open')
        on conflict (student_id, review_id) do update set state = 'open';
      v_kind := 'review'; v_item := q.review_id; select title into v_title from public.reviews where id = q.review_id;
    end if;
  end if;
  -- the course's teacher (as record_access_sale finds them); a course of the academy itself has no share
  select s.teacher_id into v_teacher from public.subjects s join public.profiles p on p.id = s.teacher_id and p.role = 'teacher'
    where s.id = q.subject_id;
  if v_teacher is null then
    select ss.staff_id into v_teacher from public.staff_subjects ss join public.profiles p on p.id = ss.staff_id and p.role = 'teacher'
      where ss.subject_id = q.subject_id order by ss.created_at, ss.staff_id limit 1;
  end if;
  insert into public.access_sales (student_id, subject_id, item_kind, item_id, title, teacher_id, price, teacher_percent, collector, opened_by)
    values (q.student_id, q.subject_id, v_kind, v_item, left(coalesce(v_title, ''), 200), v_teacher, round(p_amount, 2),
            case when v_teacher is null then 0 else public.teacher_percent_now(v_teacher, q.subject_id) end, 'academy', auth.uid())
    on conflict on constraint access_sales_once do update set price = round(coalesce(v_prev, 0) + p_amount, 2), collector = 'academy',
      teacher_id = excluded.teacher_id, teacher_percent = excluded.teacher_percent, edited_by = auth.uid(), edited_at = now();
  -- the course account: paid so far and the course price (what is still owed shows from these two)
  if v_kind = 'course' then
    select case when discount_on and discount_price is not null and discount_price < month_price then discount_price else month_price end
      into v_price from public.subjects where id = q.subject_id;
    select total, paid into v_total, v_paid from public.student_course_payments where student_id = q.student_id and subject_id = q.subject_id;
    insert into public.student_course_payments (student_id, subject_id, total, paid, updated_by, updated_at)
      values (q.student_id, q.subject_id, greatest(coalesce(nullif(v_total, 0), v_price, 0), 0), round(coalesce(v_paid, 0) + p_amount, 2), auth.uid(), now())
      on conflict (student_id, subject_id) do update set
        total = greatest(coalesce(nullif(public.student_course_payments.total, 0), v_price, 0), 0),
        paid = round(public.student_course_payments.paid + p_amount, 2), updated_by = auth.uid(), updated_at = now();
  end if;
  update public.access_requests set status = 'approved', decided_by = auth.uid(), decided_at = now(),
    note = coalesce(note, 'تم الاستلام') where id = p_request;
end $$;
revoke execute on function public.confirm_payment(uuid, numeric) from public, anon;
grant execute on function public.confirm_payment(uuid, numeric) to authenticated;

-- the course's teacher reads paid and owed for their own students (the admin team still never sees money)
drop policy if exists scp_teacher_read on public.student_course_payments;
create policy scp_teacher_read on public.student_course_payments for select to authenticated
  using (public.is_teacher() and public.owns_subject(subject_id));

-- the student's own payments, as the academy marked them received
create or replace function public.my_payments()
returns table (title text, kind text, course text, amount numeric, paid_at timestamptz)
language sql stable security definer set search_path = public as $$
  select x.title, x.item_kind, s.name, x.price, x.created_at
  from public.access_sales x left join public.subjects s on s.id = x.subject_id
  where x.student_id = auth.uid() and x.price > 0
  order by x.created_at desc
  limit 100
$$;
revoke execute on function public.my_payments() from public, anon;
grant execute on function public.my_payments() to authenticated;

-- 6. last seen for team members and teachers: when they were last on the site and how many minutes that last
--    visit lasted (a visit ends after 10 minutes without activity). The admin sees it on «الحسابات».
create table if not exists public.staff_presence (
  staff_id uuid primary key references public.profiles(id) on delete cascade,
  last_seen timestamptz not null default now(),
  session_start timestamptz,
  session_minutes int
);
alter table public.staff_presence enable row level security;
drop policy if exists sp_read on public.staff_presence;
create policy sp_read on public.staff_presence for select to authenticated
  using (staff_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.staff_presence from anon;
grant select on public.staff_presence to authenticated;
grant all on public.staff_presence to service_role;
-- what is known already: the last minute counted for each person (the length of that visit is not known)
insert into public.staff_presence (staff_id, last_seen)
  select staff_id, max(last_seen) from public.staff_activity group by staff_id
  on conflict (staff_id) do nothing;

create or replace function public.touch_activity() returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Africa/Cairo')::date;
begin
  if not (public.is_staff() or public.is_manager() or public.is_sales()) then return; end if;
  insert into public.staff_activity (staff_id, day, minutes) values (auth.uid(), d, 1)
  on conflict (staff_id, day) do update set
    minutes = public.staff_activity.minutes + case when now() - public.staff_activity.last_seen >= interval '50 seconds' then 1 else 0 end,
    last_seen = case when now() - public.staff_activity.last_seen >= interval '50 seconds' then now() else public.staff_activity.last_seen end;
  -- round 32: the current visit (a new one starts after 10 minutes without activity)
  insert into public.staff_presence (staff_id, last_seen, session_start, session_minutes) values (auth.uid(), now(), now(), 1)
  on conflict (staff_id) do update set
    session_start = case when now() - public.staff_presence.last_seen > interval '10 minutes' or public.staff_presence.session_start is null
                         then now() else public.staff_presence.session_start end,
    session_minutes = case when now() - public.staff_presence.last_seen > interval '10 minutes' or public.staff_presence.session_minutes is null then 1
                           when now() - public.staff_presence.last_seen >= interval '50 seconds' then public.staff_presence.session_minutes + 1
                           else public.staff_presence.session_minutes end,
    last_seen = case when now() - public.staff_presence.last_seen >= interval '50 seconds' then now() else public.staff_presence.last_seen end;
end $$;

-- the daily clean-up (the site's daily job) removes activity days older than 35 days, to keep the free space.
-- «آخر ظهور», the last visit's minutes and the 30-day totals keep working. Payments, payouts, grades and
-- course openings are never touched.
create or replace function public.cleanup_old_activity() returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.staff_activity where day < ((now() at time zone 'Africa/Cairo')::date - 35);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.cleanup_old_activity() from public, anon, authenticated;
grant execute on function public.cleanup_old_activity() to service_role;

-- 7. questions inside the lesson video: a stop may hold up to 10 questions (the 2nd and 3rd attempts show a
--    different one). Students still never receive the answers. A broken question is checked safely.
create or replace function public.fun_public_data(p_kind text, p_data jsonb, p_seed text) returns jsonb
language sql immutable as $fn$
  select case p_kind
    when 'quiz' then jsonb_build_object('q', p_data->'q', 'options', p_data->'options',
      -- round 32: the other questions of a stop, without their answers
      'more', (select coalesce(jsonb_agg(jsonb_build_object('q', m->'q', 'options', m->'options') order by i), '[]'::jsonb)
               from jsonb_array_elements(case when jsonb_typeof(p_data->'more') = 'array' then p_data->'more' else '[]'::jsonb end) with ordinality as z(m, i)
               where jsonb_typeof(m) = 'object'))
    when 'truefalse' then jsonb_build_object('q', p_data->'q')
    when 'match' then jsonb_build_object(
      'lefts', (select coalesce(jsonb_agg(p->0 order by i), '[]'::jsonb) from jsonb_array_elements(coalesce(p_data->'pairs', '[]'::jsonb)) with ordinality as x(p, i)),
      'rights', public.fun_shuffle((select coalesce(jsonb_agg(p->1), '[]'::jsonb) from jsonb_array_elements(coalesce(p_data->'pairs', '[]'::jsonb)) as y(p)), p_seed))
    when 'order' then jsonb_build_object('hint', p_data->'hint',
      'words', public.fun_shuffle(to_jsonb(regexp_split_to_array(btrim(coalesce(p_data->>'sentence', '')), '\s+')), p_seed))
    when 'spell' then jsonb_build_object('hint', p_data->'hint', 'len', char_length(btrim(coalesce(p_data->>'word', ''))))
    when 'lab' then jsonb_build_object('lab', p_data->'lab', 'note', p_data->'note')
    else '{}'::jsonb end
$fn$;

CREATE OR REPLACE FUNCTION public.fun_answer(p_activity uuid, p_answer jsonb)
 RETURNS TABLE(correct boolean, points integer, solution jsonb, first boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
#variable_conflict use_column
declare a record; ok boolean; sol jsonb; pts int := 0; fst boolean := false; tch uuid; norm text; want text; item int := 0; q jsonb;
begin
  select * into a from public.fun_activities where id = p_activity;
  if not found then raise exception 'not found'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then
    -- the course's teacher may try it out (nothing is saved)
    if not public.owns_subject(a.subject_id) then raise exception 'not allowed'; end if;
  elsif not a.live or not public.can_view_lesson(auth.uid(), a.lesson_id) or not public.fun_lesson_on(a.lesson_id) then
    raise exception 'not allowed';
  end if;
  if a.kind = 'quiz' then
    -- round 32: a stop inside the video may hold more questions (data.more); item 0 is the first question
    item := case when (p_answer->>'item') ~ '^\d{1,2}$' then (p_answer->>'item')::int else 0 end;
    q := case when item = 0 then a.data else a.data->'more'->(item - 1) end;
    if q is null or jsonb_typeof(q) <> 'object' then q := a.data; end if;
    ok := (p_answer->>'pick') ~ '^\d+$' and (q->>'answer') ~ '^\d+$' and (p_answer->>'pick')::int = (q->>'answer')::int;
    sol := jsonb_build_object('answer', case when (q->>'answer') ~ '^\d+$' then (q->>'answer')::int end);
  elsif a.kind = 'truefalse' then
    ok := (p_answer->>'pick') in ('true','false') and (p_answer->>'pick')::boolean = (a.data->>'answer')::boolean;
    sol := jsonb_build_object('answer', (a.data->>'answer')::boolean);
  elsif a.kind = 'match' then
    sol := jsonb_build_object('rights', (select coalesce(jsonb_agg(p->1 order by i), '[]'::jsonb) from jsonb_array_elements(coalesce(a.data->'pairs', '[]'::jsonb)) with ordinality as x(p, i)));
    ok := coalesce(p_answer->'rights', 'null'::jsonb) = sol->'rights';
  elsif a.kind = 'order' then
    want := lower(regexp_replace(btrim(coalesce(a.data->>'sentence', '')), '\s+', ' ', 'g'));
    norm := lower(regexp_replace(btrim(coalesce(p_answer->>'text', '')), '\s+', ' ', 'g'));
    ok := want <> '' and norm = want;
    sol := jsonb_build_object('sentence', a.data->>'sentence');
  elsif a.kind = 'spell' then
    ok := lower(btrim(coalesce(p_answer->>'text', ''))) = lower(btrim(coalesce(a.data->>'word', ''))) and btrim(coalesce(a.data->>'word', '')) <> '';
    sol := jsonb_build_object('word', a.data->>'word');
  else
    ok := true; sol := '{}'::jsonb;
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'student') then
    insert into public.fun_attempts (activity_id, student_id, correct, points)
      values (a.id, auth.uid(), ok, case when ok then a.points else 0 end)
      on conflict do nothing;
    fst := found;
    if fst and ok and a.points > 0 then
      select teacher_id into tch from public.subjects where id = a.subject_id;
      insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
        values (auth.uid(), a.subject_id, tch, 'activity', a.points, a.id) on conflict do nothing;
      pts := a.points;
    end if;
  end if;
  return query select ok, pts, sol, fst;
end $fn$;

-- ============ 8) reset a student's devices (admin; the admin team asks through «طلباتي للمدير») ============
-- Clears every registered device for the device limit and ends the student's sign-ins, so they sign in again fresh.
create table if not exists public.device_resets (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  reset_by uuid references public.profiles(id) on delete set null,
  devices_removed int not null default 0,
  signed_out boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists device_resets_student on public.device_resets (student_id, created_at desc);
create index if not exists device_resets_by on public.device_resets (reset_by);
alter table public.device_resets enable row level security;
drop policy if exists dr_admin_read on public.device_resets;
create policy dr_admin_read on public.device_resets for select to authenticated using ((select public.is_admin()));

create or replace function public.reset_devices(p_student uuid) returns jsonb
language plpgsql security definer set search_path = public as $fn$
declare n int := 0; gone boolean := false;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.profiles where id = p_student and role = 'student') then raise exception 'not a student'; end if;
  delete from public.student_devices where student_id = p_student;
  get diagnostics n = row_count;
  update public.admin_alerts set seen = true where student_id = p_student and kind in ('device_limit', 'new_device') and not seen;
  -- end every open sign-in (their refresh tokens go with the sessions); skipped quietly where this role may not touch auth
  begin
    execute 'delete from auth.sessions where user_id = $1' using p_student;
    gone := true;
  exception when others then gone := false;
  end;
  insert into public.device_resets (student_id, reset_by, devices_removed, signed_out) values (p_student, auth.uid(), n, gone);
  return jsonb_build_object('devices', n, 'signed_out', gone);
end $fn$;
revoke all on function public.reset_devices(uuid) from public, anon;
grant execute on function public.reset_devices(uuid) to authenticated;

notify pgrst, 'reload schema';
