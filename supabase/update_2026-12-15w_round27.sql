-- Round 27 (Dec 15): printing once, WhatsApp number, BoUdy Quest for everyone
-- * Printing: an approval now covers ONE print. When the student prints, the request turns to "used"; printing again
--   needs a new request and a new approval. The course's teacher may now approve or decline print requests for his
--   own courses (the admin still decides every request).
-- * Profiles: an optional WhatsApp number (the call number stays required at sign-up). The student may change it.
-- * BoUdy Quest:
--   - A fall or any loss now sends the student back to the START OF THE SAME LEVEL, never to level 1. The points
--     won inside that level are taken back; the points of the levels already passed stay.
--   - A course's game is for the students who have that course open (it shows inside the course).
--   - A student with no course open may play ONE free run in the academy world, without questions, up to 5 levels.
--     At each question door the game tells him what enrolled students get there. The free run never enters the
--     ranking. A student who has played before (and has no course now) gets no free run.
--   - The ranking and the team's list now carry each student's photo.
-- Run after round 26 (update_2026-12-15v_round26.sql). Safe to run more than once.

-- ---------------------------------------------------------------- printing: once per approval
alter table public.print_requests add column if not exists used_at timestamptz;
alter table public.print_requests drop constraint if exists print_requests_status_check;
alter table public.print_requests add constraint print_requests_status_check
  check (status in ('pending','approved','rejected','used'));

-- the course's teacher sees the print requests of his own courses
drop policy if exists pr_read on public.print_requests;
create policy pr_read on public.print_requests for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or (public.is_teacher() and public.owns_subject(subject_id)));

-- whole-course request (older path): again after a decline or after the approved print was used
create or replace function public.request_print(p_subject uuid) returns text
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if auth.uid() is null or not public.student_ok(auth.uid())
     or coalesce((select role from public.profiles where id = auth.uid()), '') <> 'student'
     or not public.has_subject_access(auth.uid(), p_subject) then
    raise exception 'not allowed';
  end if;
  insert into public.print_requests (student_id, subject_id) values (auth.uid(), p_subject)
  on conflict (student_id, subject_id) where file_id is null do update
    set status = 'pending', created_at = now(), decided_by = null, decided_at = null, used_at = null
    where public.print_requests.status in ('rejected','used');
  select status into st from public.print_requests where student_id = auth.uid() and subject_id = p_subject and file_id is null;
  return st;
end $$;

-- one PDF file: again after a decline or after the approved print was used
create or replace function public.request_print_file(p_subject uuid, p_kind text, p_file uuid, p_title text) returns text
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if auth.uid() is null or not public.student_ok(auth.uid())
     or coalesce((select role from public.profiles where id = auth.uid()), '') <> 'student'
     or not public.has_subject_access(auth.uid(), p_subject)
     or p_kind not in ('lesson-pdf','lesson-sol','review','material','item') or p_file is null then
    raise exception 'not allowed';
  end if;
  insert into public.print_requests (student_id, subject_id, file_kind, file_id, file_title)
  values (auth.uid(), p_subject, p_kind, p_file, left(coalesce(p_title, ''), 200))
  on conflict (student_id, file_kind, file_id) where file_id is not null do update
    set status = 'pending', created_at = now(), decided_by = null, decided_at = null, used_at = null, file_title = excluded.file_title
    where public.print_requests.status in ('rejected','used');
  select status into st from public.print_requests where student_id = auth.uid() and file_kind = p_kind and file_id = p_file;
  return st;
end $$;

-- the admin, or the teacher of that course, approves or declines (or takes an approval back)
create or replace function public.decide_print(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select subject_id into sid from public.print_requests where id = p_id;
  if sid is null then raise exception 'not found'; end if;
  if not (public.is_admin() or (public.is_teacher() and public.owns_subject(sid))) then raise exception 'not allowed'; end if;
  if p_to not in ('approved','rejected') then raise exception 'bad value'; end if;
  update public.print_requests set status = p_to, decided_by = auth.uid(), decided_at = now(), used_at = null where id = p_id;
end $$;

-- the student presses Print: the approval is spent here, before the print window opens. true = may print now.
-- The file's own approval is used first; an older whole-course approval also works once.
create or replace function public.use_print(p_subject uuid, p_kind text, p_file uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if auth.uid() is null or not public.student_ok(auth.uid())
     or coalesce((select role from public.profiles where id = auth.uid()), '') <> 'student'
     or not public.has_subject_access(auth.uid(), p_subject) then
    return false;
  end if;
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
revoke execute on function public.decide_print(uuid, text) from public, anon;
grant execute on function public.decide_print(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------- WhatsApp number (optional)
alter table public.profiles add column if not exists whatsapp text;
alter table public.profiles drop constraint if exists profiles_whatsapp_check;
alter table public.profiles add constraint profiles_whatsapp_check check (whatsapp is null or whatsapp ~ '^\+?[0-9]{8,15}$');

-- ---------------------------------------------------------------- BoUdy Quest
alter table public.quest_state add column if not exists trial boolean not null default false;   -- this run is the free run
alter table public.quest_state add column if not exists free_runs int not null default 0;
do $$
begin
  -- the score at the start of the level: a loss goes back to it. Added once: ended runs start again from 0.
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'quest_state' and column_name = 'level_score') then
    alter table public.quest_state add column level_score int not null default 0;
    update public.quest_state set score = 0, level = 1 where not in_run;
    update public.quest_state set level_score = score;
  end if;
end $$;

-- ---------------------------------------------------------------- paid game entry for students with no course
-- The admin sets the amount, where to transfer, where to send the screenshot and how many times one student may pay.
-- The student says "I paid", the admin or the admin team approves, and the pass opens the academy game with questions
-- (and its ranking and prize) until the prize end date of that time (no date = no end).
alter table public.fun_settings add column if not exists quest_pass_on boolean not null default false;
alter table public.fun_settings add column if not exists quest_pass_price int not null default 30;
alter table public.fun_settings drop constraint if exists fun_settings_quest_pass_price_check;
alter table public.fun_settings add constraint fun_settings_quest_pass_price_check check (quest_pass_price between 0 and 100000);
alter table public.fun_settings add column if not exists quest_pass_wallet text;
alter table public.fun_settings drop constraint if exists fun_settings_quest_pass_wallet_check;
alter table public.fun_settings add constraint fun_settings_quest_pass_wallet_check check (quest_pass_wallet is null or char_length(quest_pass_wallet) <= 300);
alter table public.fun_settings add column if not exists quest_pass_proof text;
alter table public.fun_settings drop constraint if exists fun_settings_quest_pass_proof_check;
alter table public.fun_settings add constraint fun_settings_quest_pass_proof_check check (quest_pass_proof is null or char_length(quest_pass_proof) <= 300);
alter table public.fun_settings add column if not exists quest_pass_max int not null default 1;
alter table public.fun_settings drop constraint if exists fun_settings_quest_pass_max_check;
alter table public.fun_settings add constraint fun_settings_quest_pass_max_check check (quest_pass_max between 1 and 50);

create table if not exists public.quest_passes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  amount int not null default 0 check (amount between 0 and 100000),
  ref text check (ref is null or char_length(ref) <= 120),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  until date,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null
);
create index if not exists quest_passes_student on public.quest_passes (student_id, status);
create index if not exists quest_passes_status on public.quest_passes (status, created_at desc);
alter table public.quest_passes enable row level security;
drop policy if exists qp_read on public.quest_passes;
create policy qp_read on public.quest_passes for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.is_manager());
revoke insert, update, delete on public.quest_passes from authenticated, anon;
grant select on public.quest_passes to authenticated;
grant all on public.quest_passes to service_role;

-- does this student hold an approved pass that has not ended?
create or replace function public.quest_pass_ok(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.quest_passes q where q.student_id = p_student and q.status = 'approved'
    and (q.until is null or q.until >= (now() at time zone 'Africa/Cairo')::date))
$$;

-- the student: "I sent the transfer" (only a student with no course; one waiting request at a time; up to the admin's limit)
create or replace function public.quest_pass_request(p_ref text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fs record; me record; nid uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role <> 'student' or me.blocked or coalesce(me.approval, 'approved') <> 'approved' then raise exception 'not allowed'; end if;
  select * into fs from public.fun_settings where id;
  if not coalesce(fs.quest_pass_on, false) then raise exception 'pass off'; end if;
  if not public.quest_world_ok(public.quest_academy()) then raise exception 'not allowed'; end if;
  if public.quest_course_member() then raise exception 'has course'; end if;
  perform 1 from public.profiles where id = auth.uid() for update;
  if public.quest_pass_ok(auth.uid()) then raise exception 'pass active'; end if;
  if exists (select 1 from public.quest_passes where student_id = auth.uid() and status = 'pending') then raise exception 'pass pending'; end if;
  if (select count(*) from public.quest_passes where student_id = auth.uid() and status = 'approved') >= fs.quest_pass_max then raise exception 'pass limit'; end if;
  insert into public.quest_passes (student_id, amount, ref) values (auth.uid(), fs.quest_pass_price, nullif(btrim(left(coalesce(p_ref, ''), 120)), ''))
    returning id into nid;
  return nid;
end $$;

-- the admin or the admin team: approve (open until the prize end date) or decline
create or replace function public.quest_pass_decide(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  if p_to not in ('approved','rejected') then raise exception 'bad state'; end if;
  update public.quest_passes set status = p_to, decided_at = now(), decided_by = auth.uid(),
      until = case when p_to = 'approved' then (select quest_prize_until from public.fun_settings where id) else null end
    where id = p_id;
  if not found then raise exception 'not found'; end if;
end $$;

-- does this student have at least one course open now? (the paid game pass is not a course)
create or replace function public.quest_course_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from (
      select o.subject_id from public.access_overrides o
        where o.student_id = auth.uid() and o.lesson_id is null and o.state in ('open','all')
      union
      select s.subject_id from public.subscriptions s
        where s.student_id = auth.uid() and now() between s.starts_at and s.ends_at) x
    where public.has_subject_access(auth.uid(), x.subject_id))
$$;

-- may this student play with questions? a course open now, or an approved paid game pass
create or replace function public.quest_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.quest_course_member() or public.quest_pass_ok(auth.uid())
$$;

-- may this student play this world? A course world now needs that course open.
create or replace function public.quest_world_ok(p_world uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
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

-- a loss: back to the start of the same level (the free run simply ends)
create or replace function public.quest_end(p_world uuid) returns void
language sql security definer set search_path = public as $$
  update public.quest_state set in_run = false, question_id = null, deadline = null, doors = 0,
      losses = losses + case when trial then 0 else 1 end,
      level = case when trial then 1 else level end,
      score = case when trial then 0 else level_score end,
      level_score = case when trial then 0 else level_score end,
      trial = false, updated_at = now()
    where student_id = auth.uid() and world = p_world and in_run
$$;

-- the worlds: mode = 'play' (enrolled or paid pass), 'free' (free run not used yet), 'used' (free run used);
-- pass = 'course' | 'approved' | 'pending' | null
drop function if exists public.quest_worlds();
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
    case when mem then 'play' when coalesce(st.free_runs, 0) = 0 and coalesce(st.runs, 0) = 0 then 'free' else 'used' end,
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

-- start (or go on): the enrolled student goes on from the start of the level he is at.
-- A run left half-way (page closed or reloaded) counts as a loss of that level.
create or replace function public.quest_begin(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; mem boolean := public.quest_member();
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  insert into public.quest_state (student_id, world) values (auth.uid(), p_world) on conflict do nothing;
  perform public.quest_end(p_world);
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not mem then
    if p_world <> public.quest_academy() or st.free_runs > 0 or st.runs > 0 then raise exception 'trial used'; end if;
    update public.quest_state set in_run = true, trial = true, level = 1, level_started_at = now(), doors = 0, question_id = null,
        deadline = null, score = 0, level_score = 0, free_runs = free_runs + 1, updated_at = now()
      where student_id = auth.uid() and world = p_world
      returning * into st;
  else
    update public.quest_state set in_run = true, trial = false, level_started_at = now(), doors = 0, question_id = null,
        deadline = null, level_score = score, runs = runs + 1, updated_at = now()
      where student_id = auth.uid() and world = p_world
      returning * into st;
  end if;
  return jsonb_build_object('level', st.level, 'best', st.best, 'best_score', st.best_score, 'score', st.score,
    'runs', st.runs, 'losses', st.losses, 'trial', st.trial, 'trial_max', 5,
    'questions', case when st.trial then 0 else (select count(*) from public.quest_pool(p_world)) end,
    'levels', public.quest_made(p_world), 'per', (select quest_points from public.fun_settings where id));
end $$;

-- the question door. In the free run there is no question: the game shows what enrolled students get here.
create or replace function public.quest_door(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; pick uuid; fixed uuid; q record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run then raise exception 'not playing'; end if;
  if st.trial then return jsonb_build_object('trial', true, 'question', null); end if;
  if st.question_id is not null then
    if now() > st.deadline + interval '3 seconds' then
      perform public.quest_end(p_world);
      return jsonb_build_object('lost', true, 'score', st.level_score, 'level', st.level);
    end if;
    select * into q from public.quest_questions where id = st.question_id;
    return jsonb_build_object('question', jsonb_build_object('id', q.id, 'q', q.question, 'options', q.options, 'img', q.image),
      'seconds', greatest(1, ceil(extract(epoch from (st.deadline - now()))))::int, 'total', q.seconds);
  end if;
  if st.doors = 0 then
    select l.question_id into fixed from public.quest_levels l
      where l.active and l.subject_id is not distinct from nullif(p_world, public.quest_academy())
      order by l.position, l.created_at, l.id offset greatest(st.level - 1, 0) limit 1;
    if fixed is not null and exists (select 1 from public.quest_pool(p_world) x where x.id = fixed) then pick := fixed; end if;
  end if;
  if pick is null then
    select x.id into pick from public.quest_pool(p_world) x
      left join public.quest_seen s on s.question_id = x.id and s.student_id = auth.uid()
      order by s.seen_at nulls first, random() limit 1;
  end if;
  if pick is null then return jsonb_build_object('question', null); end if;
  select * into q from public.quest_questions where id = pick;
  update public.quest_state set question_id = pick, deadline = now() + make_interval(secs => q.seconds), updated_at = now()
    where student_id = auth.uid() and world = p_world;
  update public.quest_questions set asked = asked + 1 where id = pick;
  insert into public.quest_seen (student_id, question_id) values (auth.uid(), pick)
    on conflict (student_id, question_id) do update set seen_at = now();
  return jsonb_build_object('question', jsonb_build_object('id', q.id, 'q', q.question, 'options', q.options, 'img', q.image),
    'seconds', q.seconds, 'total', q.seconds);
end $$;

-- the answer (as in round 22b). Wrong or late: back to the start of the same level.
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
  late := now() > st.deadline + interval '3 seconds';   -- a little extra for a slow connection
  if not late and p_pick is not null and p_pick = q.answer then
    left_s := greatest(0, extract(epoch from (st.deadline - now())));
    pts := 10 + round(5 * least(1, left_s / greatest(q.seconds, 1)))::int + least(greatest(st.level - 1, 0), 10);
    update public.quest_questions set right_n = right_n + 1 where id = q.id;
    select quest_points into per from public.fun_settings where id;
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

-- the level is done: on to the next one. The free run ends after level 5.
create or replace function public.quest_clear(p_world uuid, p_level int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run or st.level <> p_level or st.question_id is not null then raise exception 'not playing'; end if;
  if now() < st.level_started_at + interval '4 seconds' then raise exception 'too fast'; end if;
  if not st.trial and st.doors < 1 and exists (select 1 from public.quest_pool(p_world)) then raise exception 'no door'; end if;
  if st.trial and st.level >= 5 then
    perform public.quest_end(p_world);
    return jsonb_build_object('trial_done', true, 'level', 5, 'score', 0, 'points', 0);
  end if;
  update public.quest_state set level = level + 1,
      best = case when trial then best else greatest(best, level) end,
      best_at = case when not trial and level > best then now() else best_at end,
      level_started_at = now(), doors = 0, level_score = score, updated_at = now()
    where student_id = auth.uid() and world = p_world
    returning * into st;
  return jsonb_build_object('level', st.level, 'best', st.best, 'score', st.score, 'points', 0, 'trial', st.trial);
end $$;

create or replace function public.quest_lose(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; was boolean;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select trial into was from public.quest_state where student_id = auth.uid() and world = p_world;
  perform public.quest_end(p_world);
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world;
  return jsonb_build_object('level', coalesce(st.level, 1), 'best', coalesce(st.best, 0), 'best_score', coalesce(st.best_score, 0),
    'score', coalesce(st.score, 0), 'losses', coalesce(st.losses, 0), 'trial_done', coalesce(was, false));
end $$;

-- ---------------------------------------------------------------- the academy's rival (at most 2)
-- A rival the admin makes (his chosen code, name and photo) to push the top students. When switched on it climbs
-- in steps (step points every N minutes, worked out when the ranking is opened: nothing runs in the background),
-- up to "margin" points above the best real student of that world, then waits until the admin presses Continue.
-- It is always marked as the academy's rival on the ranking and it never takes the prize.
create table if not exists public.quest_rivals (
  id uuid primary key default gen_random_uuid(),
  world uuid not null default '00000000-0000-0000-0000-000000000000',
  code text not null check (char_length(btrim(code)) between 1 and 30),
  name text check (name is null or char_length(name) <= 60),
  avatar_path text check (avatar_path is null or char_length(avatar_path) <= 200),
  score int not null default 0 check (score between 0 and 100000000),
  margin int not null default 150 check (margin between 0 and 100000),
  step int not null default 50 check (step between 1 and 100000),
  every_min int not null default 60 check (every_min between 5 and 1440),
  active boolean not null default false,
  waiting boolean not null default false,
  stepped_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.quest_rivals enable row level security;
drop policy if exists qr_admin on public.quest_rivals;
create policy qr_admin on public.quest_rivals for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.quest_rivals to authenticated;
grant all on public.quest_rivals to service_role;

create or replace function public.quest_rivals_max() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('quest_rivals'));
  if (select count(*) from public.quest_rivals) >= 2 then raise exception 'two rivals at most'; end if;
  return new;
end $$;
drop trigger if exists quest_rivals_max on public.quest_rivals;
create trigger quest_rivals_max before insert on public.quest_rivals for each row execute function public.quest_rivals_max();

-- the best real student's score in a world (test accounts and rivals never count)
create or replace function public.quest_leader(p_world uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(max(st.best_score), 0) from public.quest_state st
    join public.profiles s on s.id = st.student_id and s.role = 'student' and not s.is_test
  where st.world = p_world and st.runs > 0
$$;

-- move the switched-on rivals of a world forward by the steps due since the last look
create or replace function public.quest_rival_tick(p_world uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record; n int; cap int;
begin
  for r in select * from public.quest_rivals where world = p_world and active and not waiting for update skip locked loop
    n := floor(extract(epoch from (now() - r.stepped_at)) / 60 / r.every_min)::int;
    continue when n <= 0;
    cap := public.quest_leader(p_world) + r.margin;
    update public.quest_rivals set
        score = greatest(score, least(cap, score + least(n, 100000) * step)),
        waiting = greatest(score, least(cap, score + least(n, 100000) * step)) >= cap,
        stepped_at = stepped_at + make_interval(mins => n * every_min)
      where id = r.id;
  end loop;
end $$;

-- the ranking with each student's photo path (the site turns it into a short signed link), and the switched-on rivals,
-- marked rival = true. The free run never counts.
drop function if exists public.quest_board(uuid);
create or replace function public.quest_board(p_world uuid)
returns table (rank bigint, label text, score int, best int, me boolean, avatar text, rival boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.quest_world_ok(p_world) then return; end if;
  perform public.quest_rival_tick(p_world);
  return query
  with me as (select university_id from public.profiles where id = auth.uid()),
  all_rows as (
    select st.student_id id, st.best_score sc, st.best bl, st.best_score_at t1, st.best_at t2, false rv,
      coalesce(nullif(btrim(pr.student_code), ''), '—') lbl, pr.avatar_path av
    from public.quest_state st join public.profiles pr on pr.id = st.student_id and pr.role = 'student' and not pr.is_test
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
end $$;

drop function if exists public.quest_top();
create or replace function public.quest_top()
returns table (world uuid, student_id uuid, name text, code text, track text, score int, best int, runs int, losses int, avatar text)
language sql stable security definer set search_path = public as $$
  select x.world, x.student_id, x.full_name, x.student_code, x.track, x.best_score, x.best, x.runs, x.losses, x.avatar_path from (
    select st.world, st.student_id, p.full_name, p.student_code, coalesce(u.short, u.name) track, st.best_score, st.best, st.runs, st.losses, p.avatar_path,
      row_number() over (partition by st.world order by st.best_score desc, st.best desc, st.best_score_at nulls last, st.student_id) rn
    from public.quest_state st join public.profiles p on p.id = st.student_id and not p.is_test
    left join public.universities u on u.id = p.university_id
    where st.runs > 0 and (public.is_admin() or (st.world <> public.quest_academy() and public.owns_subject(st.world)))) x
  where x.rn <= 50
  order by x.world, x.best_score desc, x.best desc
$$;

-- ---------------------------------------------------------------- the winner, announced to everyone
-- The admin picks the winner from the real students (a rival can never be picked) and announces it: every account
-- sees a celebration once, and the game page keeps the winner on top while it is shown.
create table if not exists public.quest_winners (
  id uuid primary key default gen_random_uuid(),
  world uuid not null default '00000000-0000-0000-0000-000000000000',
  student_id uuid references public.profiles(id) on delete cascade,
  code text check (code is null or char_length(code) <= 40),
  avatar_path text check (avatar_path is null or char_length(avatar_path) <= 200),
  score int not null default 0,
  prize text check (prize is null or char_length(prize) <= 300),
  note text check (note is null or char_length(note) <= 300),
  shown boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null default auth.uid()
);
alter table public.quest_winners enable row level security;
drop policy if exists qw_read on public.quest_winners;
create policy qw_read on public.quest_winners for select to authenticated using (shown or public.is_admin());
drop policy if exists qw_write on public.quest_winners;
create policy qw_write on public.quest_winners for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.quest_winners to authenticated;
grant all on public.quest_winners to service_role;

-- the admin announces a real student as the winner (the score and photo are taken from the game, not typed)
create or replace function public.quest_announce(p_world uuid, p_student uuid, p_prize text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare st record; pr record; nid uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into pr from public.profiles where id = p_student and role = 'student' and not is_test;
  if pr.id is null then raise exception 'not a student'; end if;
  select * into st from public.quest_state where student_id = p_student and world = p_world and runs > 0;
  if st.student_id is null then raise exception 'not a player'; end if;
  insert into public.quest_winners (world, student_id, code, avatar_path, score, prize, note)
    values (p_world, p_student, pr.student_code, pr.avatar_path, st.best_score,
            nullif(btrim(left(coalesce(p_prize, ''), 300)), ''), nullif(btrim(left(coalesce(p_note, ''), 300)), ''))
    returning id into nid;
  return nid;
end $$;

-- ---------------------------------------------------------------- e-mail: parents of school students, announcements
-- The parent's e-mail is added by the admin or the admin team only (after they check it with the parent).
alter table public.profiles add column if not exists parent_email text;
alter table public.profiles drop constraint if exists profiles_parent_email_check;
alter table public.profiles add constraint profiles_parent_email_check
  check (parent_email is null or (char_length(parent_email) <= 200 and parent_email ~* '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'));
alter table public.profiles add column if not exists parent_optout boolean not null default false;
alter table public.profiles add column if not exists email_optout boolean not null default false;

create or replace function public.protect_parent_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not (public.is_admin() or public.is_manager()) then
    if new.parent_email is distinct from old.parent_email or new.parent_optout is distinct from old.parent_optout then
      raise exception 'not allowed';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_parent_email on public.profiles;
create trigger protect_parent_email before update on public.profiles for each row execute function public.protect_parent_email();

alter table public.exam_attempts add column if not exists parent_mailed_at timestamptz;
alter table public.fun_settings add column if not exists parent_mail_on boolean not null default true;
alter table public.fun_settings add column if not exists parent_cheer_pct int not null default 90;
alter table public.fun_settings drop constraint if exists fun_settings_parent_cheer_pct_check;
alter table public.fun_settings add constraint fun_settings_parent_cheer_pct_check check (parent_cheer_pct between 1 and 100);

-- announcement e-mails, sent in batches (the free plan of the mail service allows a set number a day)
create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (char_length(btrim(subject)) between 1 and 150),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  audience text not null default 'students' check (audience in ('students','everyone')),
  winner_id uuid references public.quest_winners(id) on delete set null,
  sent int not null default 0,
  failed int not null default 0,
  done boolean not null default false,
  last_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null default auth.uid()
);
create table if not exists public.email_sends (
  campaign_id uuid not null references public.email_campaigns(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  ok boolean not null default true,
  at timestamptz not null default now(),
  primary key (campaign_id, profile_id)
);
alter table public.email_campaigns enable row level security;
alter table public.email_sends enable row level security;
drop policy if exists ec_admin on public.email_campaigns;
create policy ec_admin on public.email_campaigns for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists es_admin on public.email_sends;
create policy es_admin on public.email_sends for select to authenticated using (public.is_admin());
grant select, insert, update, delete on public.email_campaigns to authenticated;
grant select on public.email_sends to authenticated;
grant all on public.email_campaigns, public.email_sends to service_role;

revoke execute on function public.quest_end(uuid) from public, anon, authenticated;
grant execute on function public.quest_end(uuid) to service_role;
revoke execute on function public.quest_rival_tick(uuid), public.quest_rivals_max(), public.protect_parent_email() from public, anon, authenticated;
revoke execute on function public.quest_announce(uuid, uuid, text, text) from public, anon;
grant execute on function public.quest_announce(uuid, uuid, text, text) to authenticated, service_role;
grant execute on function public.quest_rival_tick(uuid) to service_role;
revoke execute on function public.quest_leader(uuid), public.quest_pass_ok(uuid) from public, anon, authenticated;
grant execute on function public.quest_leader(uuid), public.quest_pass_ok(uuid) to service_role;
revoke execute on function public.quest_course_member(), public.quest_pass_request(text), public.quest_pass_decide(uuid, text) from public, anon;
grant execute on function public.quest_course_member(), public.quest_pass_request(text), public.quest_pass_decide(uuid, text) to authenticated, service_role;
revoke execute on function public.quest_member() from public, anon;
grant execute on function public.quest_member() to authenticated, service_role;
revoke execute on function public.quest_worlds(), public.quest_begin(uuid), public.quest_door(uuid), public.quest_answer(uuid, uuid, int),
  public.quest_clear(uuid, int), public.quest_lose(uuid), public.quest_board(uuid), public.quest_top() from public, anon;
grant execute on function public.quest_worlds(), public.quest_begin(uuid), public.quest_door(uuid), public.quest_answer(uuid, uuid, int),
  public.quest_clear(uuid, int), public.quest_lose(uuid), public.quest_board(uuid), public.quest_top()
  to authenticated, service_role;

notify pgrst, 'reload schema';
