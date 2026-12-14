-- Round 22 (Dec 14): BoUdy Quest (تحدّي BoUdy), a jump-and-climb learning game that never ends.
-- * Worlds: one academy world for every student, plus one world for each course that has questions.
-- * Question doors appear along the way. At a door the game stops and the student answers a question drawn from the
--   world's question bank (the admin's bank for the academy world, the course's bank for a course world), within the
--   question's time limit. The answer is checked here and never sent to the browser before.
-- * Losing (a fall, fire, an enemy, a wrong or late answer, or leaving half-way) sends the student back to level 1.
-- * The first levels can be written by hand (title, theme, difficulty, optional fixed question); after them the game
--   keeps making longer and harder levels in the browser, without end.
-- * Finishing a level for the first time adds points (fun_settings.quest_points) into the same points, streak and
--   prize shop as the fun learning activities. The admin can show a prize for the highest level (text and end date).
-- Safe to run more than once.

alter table public.fun_settings add column if not exists quest_points int not null default 10;
alter table public.fun_settings drop constraint if exists fun_settings_quest_points_check;
alter table public.fun_settings add constraint fun_settings_quest_points_check check (quest_points between 0 and 1000);
alter table public.fun_settings add column if not exists quest_prize text;
alter table public.fun_settings drop constraint if exists fun_settings_quest_prize_check;
alter table public.fun_settings add constraint fun_settings_quest_prize_check check (quest_prize is null or char_length(quest_prize) <= 300);
alter table public.fun_settings add column if not exists quest_prize_until date;

-- ---------------------------------------------------------------- the question bank
create table if not exists public.quest_questions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete cascade,          -- null = the academy world
  university_id uuid references public.universities(id) on delete cascade,   -- academy questions: null = every track
  question text not null check (char_length(btrim(question)) between 2 and 600),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6 and pg_column_size(options) < 4000),
  answer int not null check (answer between 0 and 5),
  explain text check (explain is null or char_length(explain) <= 600),
  seconds int not null default 30 check (seconds between 5 and 300),
  active boolean not null default true,
  asked int not null default 0,
  right_n int not null default 0,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (answer < jsonb_array_length(options))
);
create index if not exists quest_questions_world on public.quest_questions (subject_id, university_id) where active;

-- ---------------------------------------------------------------- hand-made levels (optional)
create table if not exists public.quest_levels (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete cascade,          -- null = the academy world
  position int not null default 0,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  theme text not null default 'grass' check (theme in ('grass','wood','ice','fire','sand','cloud')),
  difficulty int not null default 1 check (difficulty between 1 and 10),
  question_id uuid references public.quest_questions(id) on delete set null,  -- optional fixed question
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists quest_levels_world on public.quest_levels (subject_id, position) where active;

-- a course question always follows the course (its track comes from the course)
create or replace function public.quest_question_fix() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.subject_id is not null then new.university_id := null; end if;
  return new;
end $$;
drop trigger if exists quest_question_fix on public.quest_questions;
create trigger quest_question_fix before insert or update on public.quest_questions
  for each row execute function public.quest_question_fix();

-- staff only: the admin for everything, a teacher for his own courses. Students never read these tables;
-- they get the question text through the functions below, without the answer.
alter table public.quest_questions enable row level security;
alter table public.quest_levels enable row level security;
drop policy if exists qq_staff on public.quest_questions;
create policy qq_staff on public.quest_questions for all to authenticated
  using (public.is_admin() or (subject_id is not null and public.owns_subject(subject_id)))
  with check (public.is_admin() or (subject_id is not null and public.owns_subject(subject_id)));
drop policy if exists ql_staff on public.quest_levels;
create policy ql_staff on public.quest_levels for all to authenticated
  using (public.is_admin() or (subject_id is not null and public.owns_subject(subject_id)))
  with check (public.is_admin() or (subject_id is not null and public.owns_subject(subject_id)));
revoke all on public.quest_questions, public.quest_levels from anon;
grant select, insert, update, delete on public.quest_questions, public.quest_levels to authenticated;
grant all on public.quest_questions, public.quest_levels to service_role;

-- ---------------------------------------------------------------- each student's game, per world
-- world: the course id, or 00000000-0000-0000-0000-000000000000 for the academy world.
-- One run at a time: it starts at level 1 and goes on until the student loses (a fall, fire, an enemy, a wrong or
-- late answer, or leaving the game half-way).
create table if not exists public.quest_state (
  student_id uuid not null references public.profiles(id) on delete cascade,
  world uuid not null,
  level int not null default 1,
  in_run boolean not null default false,
  level_started_at timestamptz,
  doors int not null default 0,               -- questions answered right in the current level
  question_id uuid references public.quest_questions(id) on delete set null,   -- the question on screen now
  deadline timestamptz,
  best int not null default 0,                -- the highest level finished
  runs int not null default 0,
  losses int not null default 0,
  updated_at timestamptz not null default now(),
  best_at timestamptz,                        -- when the best level was reached (an earlier record ranks higher on a tie)
  primary key (student_id, world)
);
alter table public.quest_state add column if not exists best_at timestamptz;
create table if not exists public.quest_seen (
  student_id uuid not null references public.profiles(id) on delete cascade,
  question_id uuid not null references public.quest_questions(id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (student_id, question_id)
);
alter table public.quest_state enable row level security;
alter table public.quest_seen enable row level security;
drop policy if exists qs_read on public.quest_state;
create policy qs_read on public.quest_state for select to authenticated using (student_id = auth.uid() or public.is_admin());
revoke all on public.quest_state, public.quest_seen from anon;
grant select on public.quest_state to authenticated;
grant all on public.quest_state, public.quest_seen to service_role;

-- ---------------------------------------------------------------- points: one more kind, 'quest' (once per level per world)
alter table public.fun_points drop constraint if exists fun_points_kind_check;
alter table public.fun_points add constraint fun_points_kind_check
  check (kind in ('activity','watch','homework','redeem','refund','quest'));
drop index if exists public.fun_points_once;
create unique index if not exists fun_points_once on public.fun_points (student_id, kind, ref)
  where kind in ('activity','watch','homework','quest');

-- ---------------------------------------------------------------- helpers
create or replace function public.quest_academy() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-000000000000'::uuid $$;

-- may this student play this world? (signed-in, approved student; fun learning on for the track; a course world
-- needs a published course of the student's package)
create or replace function public.quest_world_ok(p_world uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select not coalesce((select u.fun_off from public.universities u where u.id = p.university_id), false)
      and (p_world = public.quest_academy()
        or exists (select 1 from public.subjects s where s.id = p_world and s.published
          and s.university_id = p.university_id
          and (s.faculty is null or p.faculty is null or s.faculty = p.faculty)
          and (s.level is null or p.study_year is null or s.level = p.study_year)))
    from public.profiles p
    where p.id = auth.uid() and p.role = 'student' and not p.blocked and coalesce(p.approval, 'approved') = 'approved'), false)
$$;

-- the questions of a world that this student may get
create or replace function public.quest_pool(p_world uuid)
returns setof public.quest_questions
language sql stable security definer set search_path = public as $$
  select q.* from public.quest_questions q, public.profiles p
  where p.id = auth.uid() and q.active
    and ((p_world = public.quest_academy() and q.subject_id is null and (q.university_id is null or q.university_id = p.university_id))
      or (p_world <> public.quest_academy() and q.subject_id = p_world))
$$;

-- the hand-made levels of a world, in order (title, theme, difficulty; never a question)
create or replace function public.quest_made(p_world uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', l.title, 'theme', l.theme, 'difficulty', l.difficulty)
      order by l.position, l.created_at, l.id), '[]'::jsonb)
  from public.quest_levels l where l.active and l.subject_id is not distinct from nullif(p_world, public.quest_academy())
$$;

-- the run ends: back to level 1
create or replace function public.quest_end(p_world uuid) returns void
language sql security definer set search_path = public as $$
  update public.quest_state set in_run = false, level = 1, question_id = null, deadline = null, doors = 0,
      losses = losses + 1, updated_at = now()
    where student_id = auth.uid() and world = p_world and in_run
$$;

-- ---------------------------------------------------------------- the student's worlds and the prize
create or replace function public.quest_worlds()
returns table (world uuid, name text, questions bigint, best int, runs int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.quest_world_ok(public.quest_academy()) then return; end if;
  return query
  select w.id, w.name, (select count(*) from public.quest_pool(w.id)), coalesce(st.best, 0), coalesce(st.runs, 0)
  from (select public.quest_academy() id, null::text name, 0 o
        union all
        select s.id, s.name, 1 from public.subjects s
        where public.quest_world_ok(s.id) and exists (select 1 from public.quest_questions q where q.subject_id = s.id and q.active)) w
  left join public.quest_state st on st.student_id = auth.uid() and st.world = w.id
  order by w.o, w.name;
end $$;

-- ---------------------------------------------------------------- a run
-- start a run at level 1. A run left half-way (page closed or reloaded) counts as a loss.
create or replace function public.quest_begin(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  insert into public.quest_state (student_id, world) values (auth.uid(), p_world) on conflict do nothing;
  perform public.quest_end(p_world);
  update public.quest_state set in_run = true, level = 1, level_started_at = now(), doors = 0, question_id = null,
      deadline = null, runs = runs + 1, updated_at = now()
    where student_id = auth.uid() and world = p_world
    returning * into st;
  return jsonb_build_object('level', st.level, 'best', st.best, 'runs', st.runs, 'losses', st.losses,
    'questions', (select count(*) from public.quest_pool(p_world)), 'levels', public.quest_made(p_world));
end $$;

-- the student reached a question door: draw a question (the hand-made level's fixed question for its first door,
-- otherwise the one this student saw longest ago, never-seen first, at random among equals) and start its clock.
-- No question in the bank: the door just opens.
create or replace function public.quest_door(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; pick uuid; fixed uuid; q record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run then raise exception 'not playing'; end if;
  if st.question_id is not null then
    if now() > st.deadline + interval '3 seconds' then
      perform public.quest_end(p_world);
      return jsonb_build_object('lost', true);
    end if;
    select * into q from public.quest_questions where id = st.question_id;
    return jsonb_build_object('question', jsonb_build_object('id', q.id, 'q', q.question, 'options', q.options),
      'seconds', greatest(1, ceil(extract(epoch from (st.deadline - now()))))::int);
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
  return jsonb_build_object('question', jsonb_build_object('id', q.id, 'q', q.question, 'options', q.options), 'seconds', q.seconds);
end $$;

-- the answer. Right in time: the run goes on. Wrong, or after the time ran out: the run ends (back to level 1),
-- and the student is shown the right answer.
create or replace function public.quest_answer(p_world uuid, p_question uuid, p_pick int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; q record; late boolean;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run or st.question_id is null or st.question_id is distinct from p_question then
    raise exception 'no question';
  end if;
  select * into q from public.quest_questions where id = st.question_id;
  late := now() > st.deadline + interval '3 seconds';   -- a little extra for a slow connection
  if not late and p_pick is not null and p_pick = q.answer then
    update public.quest_questions set right_n = right_n + 1 where id = q.id;
    update public.quest_state set question_id = null, deadline = null, doors = doors + 1, updated_at = now()
      where student_id = auth.uid() and world = p_world;
    return jsonb_build_object('ok', true, 'explain', q.explain);
  end if;
  perform public.quest_end(p_world);
  return jsonb_build_object('ok', false, 'late', late, 'answer', q.answer, 'explain', q.explain);
end $$;

-- the level is done: on to the next one. Points the first time the student reaches past this level in this world.
-- Not accepted sooner than 4 seconds after the level started, with a question still open, or (when the world has
-- questions) without at least one question door answered in the level.
create or replace function public.quest_clear(p_world uuid, p_level int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; pts int := 0; per int; tch uuid;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run or st.level <> p_level or st.question_id is not null then raise exception 'not playing'; end if;
  if now() < st.level_started_at + interval '4 seconds' then raise exception 'too fast'; end if;
  if st.doors < 1 and exists (select 1 from public.quest_pool(p_world)) then raise exception 'no door'; end if;
  if st.level > st.best then
    select quest_points into per from public.fun_settings where id;
    if coalesce(per, 0) > 0 then
      -- course world: the course's teacher; academy world: the academy owner (his prize shop)
      tch := coalesce((select teacher_id from public.subjects where id = p_world),
        (select id from public.profiles where role = 'admin' and is_owner and not blocked order by created_at limit 1));
      insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
        values (auth.uid(), nullif(p_world, public.quest_academy()), tch, 'quest', per, md5('quest|' || p_world::text || '|' || st.level::text)::uuid)
        on conflict do nothing;
      if found then pts := per; end if;
    end if;
  end if;
  update public.quest_state set level = level + 1, best = greatest(best, level),
    best_at = case when level > best then now() else best_at end, level_started_at = now(), doors = 0, updated_at = now()
    where student_id = auth.uid() and world = p_world
    returning * into st;
  return jsonb_build_object('level', st.level, 'best', st.best, 'points', pts);
end $$;

-- the student fell, burned or hit an enemy
create or replace function public.quest_lose(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  perform public.quest_end(p_world);
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world;
  return jsonb_build_object('level', 1, 'best', coalesce(st.best, 0), 'losses', coalesce(st.losses, 0));
end $$;

-- the ranking: every student of the same track who has played this world, shown by student code only,
-- highest level first; on a tie, whoever reached it first. Capped at 300 rows to stay light.
drop function if exists public.quest_board(uuid);
create or replace function public.quest_board(p_world uuid)
returns table (rank bigint, label text, best int, me boolean)
language sql stable security definer set search_path = public as $$
  with me as (select university_id from public.profiles where id = auth.uid()),
  r as (
    select st.student_id, st.best, row_number() over (order by st.best desc, st.best_at nulls last, st.student_id) rk
    from public.quest_state st join public.profiles s on s.id = st.student_id and s.role = 'student' and not s.is_test
    where st.world = p_world and st.runs > 0 and s.university_id is not distinct from (select university_id from me))
  select r.rk, coalesce(nullif(btrim(pr.student_code), ''), '—'), r.best, r.student_id = auth.uid()
  from r join public.profiles pr on pr.id = r.student_id
  where public.quest_world_ok(p_world) and (r.rk <= 300 or r.student_id = auth.uid())
  order by r.rk
  limit 301
$$;

-- for the staff page: the best players of each world this person runs (all tracks, with the track's name)
create or replace function public.quest_top()
returns table (world uuid, student_id uuid, name text, code text, track text, best int, runs int, losses int)
language sql stable security definer set search_path = public as $$
  select x.world, x.student_id, x.full_name, x.student_code, x.track, x.best, x.runs, x.losses from (
    select st.world, st.student_id, p.full_name, p.student_code, coalesce(u.short, u.name) track, st.best, st.runs, st.losses,
      row_number() over (partition by st.world order by st.best desc, st.best_at nulls last, st.student_id) rn
    from public.quest_state st join public.profiles p on p.id = st.student_id and not p.is_test
    left join public.universities u on u.id = p.university_id
    where st.runs > 0 and (public.is_admin() or (st.world <> public.quest_academy() and public.owns_subject(st.world)))) x
  where x.rn <= 50
  order by x.world, x.best desc
$$;

revoke execute on function public.quest_world_ok(uuid), public.quest_pool(uuid), public.quest_made(uuid), public.quest_end(uuid)
  from public, anon, authenticated;
grant execute on function public.quest_world_ok(uuid), public.quest_pool(uuid), public.quest_made(uuid), public.quest_end(uuid) to service_role;
revoke execute on function public.quest_worlds(), public.quest_begin(uuid), public.quest_door(uuid), public.quest_answer(uuid, uuid, int),
  public.quest_clear(uuid, int), public.quest_lose(uuid), public.quest_board(uuid), public.quest_top() from public, anon;
grant execute on function public.quest_worlds(), public.quest_begin(uuid), public.quest_door(uuid), public.quest_answer(uuid, uuid, int),
  public.quest_clear(uuid, int), public.quest_lose(uuid), public.quest_board(uuid), public.quest_top(), public.quest_academy()
  to authenticated, service_role;
revoke execute on function public.quest_question_fix() from public, anon, authenticated;

notify pgrst, 'reload schema';
