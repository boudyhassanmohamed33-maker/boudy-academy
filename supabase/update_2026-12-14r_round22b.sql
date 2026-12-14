-- Round 22b (Dec 14): BoUdy Quest, picture questions and a score that comes from the answers.
-- * A question can be a picture (with optional text); the choices stay text. Pictures sit in a private bucket
--   (quest-media, up to 1.5 MB, made smaller on the phone first) and students get a short signed link only when
--   the question is on their screen.
-- * Score: every question answered right in time adds to the run's score: 10, plus up to 5 for a fast answer,
--   plus 1 for each level above 1 (up to +10). Finishing a level adds nothing. The ranking is by the best score,
--   with the best level beside it.
-- * Shop points (fun_settings.quest_points, default 10) come from right answers too: once for each question, the
--   first time the student answers it right, so playing the same questions again can't pile up points.
--   Finishing a level gives no shop points any more.
-- Run after round 22 (update_2026-12-14q_round22.sql). Safe to run more than once.

-- ---------------------------------------------------------------- picture questions
alter table public.quest_questions add column if not exists image text;
alter table public.quest_questions drop constraint if exists quest_questions_question_check;
alter table public.quest_questions drop constraint if exists quest_questions_text_or_image;
alter table public.quest_questions add constraint quest_questions_text_or_image check (
  char_length(btrim(question)) <= 600 and (char_length(btrim(question)) >= 2 or image is not null));
alter table public.quest_questions drop constraint if exists quest_questions_image_check;
alter table public.quest_questions add constraint quest_questions_image_check check (
  image is null or image ~ '^(academy|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quest-media', 'quest-media', false, 1572864, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- who may add or remove pictures in a folder: academy/ = the admin; <course id>/ = whoever runs that course
create or replace function public.quest_media_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text := split_part(coalesce(p_name, ''), '/', 1);
begin
  if f = 'academy' then return public.is_admin(); end if;
  if f ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return public.is_admin() or public.owns_subject(f::uuid);
  end if;
  return false;
end $$;
revoke execute on function public.quest_media_ok(text) from public, anon;
grant execute on function public.quest_media_ok(text) to authenticated, service_role;
drop policy if exists quest_media_ins on storage.objects;
drop policy if exists quest_media_sel on storage.objects;
drop policy if exists quest_media_del on storage.objects;
create policy quest_media_ins on storage.objects for insert to authenticated with check (bucket_id = 'quest-media' and public.quest_media_ok(name));
create policy quest_media_sel on storage.objects for select to authenticated using (bucket_id = 'quest-media' and public.quest_media_ok(name));
create policy quest_media_del on storage.objects for delete to authenticated using (bucket_id = 'quest-media' and public.quest_media_ok(name));

-- ---------------------------------------------------------------- the score
alter table public.quest_state add column if not exists score int not null default 0;          -- this run
alter table public.quest_state add column if not exists best_score int not null default 0;
alter table public.quest_state add column if not exists best_score_level int not null default 0; -- the level of that run
alter table public.quest_state add column if not exists best_score_at timestamptz;

-- the run ends: back to level 1 (the score of the ended run stays until the next run starts)
create or replace function public.quest_end(p_world uuid) returns void
language sql security definer set search_path = public as $$
  update public.quest_state set in_run = false, level = 1, question_id = null, deadline = null, doors = 0,
      losses = losses + 1, updated_at = now()
    where student_id = auth.uid() and world = p_world and in_run
$$;

drop function if exists public.quest_worlds();
create or replace function public.quest_worlds()
returns table (world uuid, name text, questions bigint, best int, runs int, best_score int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.quest_world_ok(public.quest_academy()) then return; end if;
  return query
  select w.id, w.name, (select count(*) from public.quest_pool(w.id)), coalesce(st.best, 0), coalesce(st.runs, 0), coalesce(st.best_score, 0)
  from (select public.quest_academy() id, null::text name, 0 o
        union all
        select s.id, s.name, 1 from public.subjects s
        where public.quest_world_ok(s.id) and exists (select 1 from public.quest_questions q where q.subject_id = s.id and q.active)) w
  left join public.quest_state st on st.student_id = auth.uid() and st.world = w.id
  order by w.o, w.name;
end $$;

create or replace function public.quest_begin(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  insert into public.quest_state (student_id, world) values (auth.uid(), p_world) on conflict do nothing;
  perform public.quest_end(p_world);
  update public.quest_state set in_run = true, level = 1, level_started_at = now(), doors = 0, question_id = null,
      deadline = null, score = 0, runs = runs + 1, updated_at = now()
    where student_id = auth.uid() and world = p_world
    returning * into st;
  return jsonb_build_object('level', st.level, 'best', st.best, 'best_score', st.best_score, 'runs', st.runs, 'losses', st.losses,
    'questions', (select count(*) from public.quest_pool(p_world)), 'levels', public.quest_made(p_world),
    'per', (select quest_points from public.fun_settings where id));
end $$;

-- the door now also sends the question's picture path (the app turns it into a short signed link)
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
      return jsonb_build_object('lost', true, 'score', st.score);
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

-- the answer. Right in time: score (10 + up to 5 for speed + 1 per level above 1, up to +10), and shop points the
-- first time this question is answered right. Wrong or late: the run ends and the right answer is shown.
create or replace function public.quest_answer(p_world uuid, p_question uuid, p_pick int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record; q record; late boolean; left_s numeric; pts int; per int; tch uuid; got int := 0;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run or st.question_id is null or st.question_id is distinct from p_question then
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
      -- course world: the course's teacher; academy world: the academy owner (his prize shop)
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
  return jsonb_build_object('ok', false, 'late', late, 'answer', q.answer, 'explain', q.explain, 'score', st.score);
end $$;

-- the level is done: on to the next one (no points for the level itself any more)
create or replace function public.quest_clear(p_world uuid, p_level int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world for update;
  if not found or not st.in_run or st.level <> p_level or st.question_id is not null then raise exception 'not playing'; end if;
  if now() < st.level_started_at + interval '4 seconds' then raise exception 'too fast'; end if;
  if st.doors < 1 and exists (select 1 from public.quest_pool(p_world)) then raise exception 'no door'; end if;
  update public.quest_state set level = level + 1, best = greatest(best, level),
    best_at = case when level > best then now() else best_at end, level_started_at = now(), doors = 0, updated_at = now()
    where student_id = auth.uid() and world = p_world
    returning * into st;
  return jsonb_build_object('level', st.level, 'best', st.best, 'score', st.score, 'points', 0);
end $$;

create or replace function public.quest_lose(p_world uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare st record;
begin
  if not public.quest_world_ok(p_world) then raise exception 'not allowed'; end if;
  perform public.quest_end(p_world);
  select * into st from public.quest_state where student_id = auth.uid() and world = p_world;
  return jsonb_build_object('level', 1, 'best', coalesce(st.best, 0), 'best_score', coalesce(st.best_score, 0),
    'score', coalesce(st.score, 0), 'losses', coalesce(st.losses, 0));
end $$;

-- the ranking: every student of the same track who has played this world, by student code only, best score first
-- (then the higher level, then whoever got there first). Capped at 300 rows.
drop function if exists public.quest_board(uuid);
create or replace function public.quest_board(p_world uuid)
returns table (rank bigint, label text, score int, best int, me boolean)
language sql stable security definer set search_path = public as $$
  with me as (select university_id from public.profiles where id = auth.uid()),
  r as (
    select st.student_id, st.best_score, st.best,
      row_number() over (order by st.best_score desc, st.best desc, st.best_score_at nulls last, st.best_at nulls last, st.student_id) rk
    from public.quest_state st join public.profiles s on s.id = st.student_id and s.role = 'student' and not s.is_test
    where st.world = p_world and st.runs > 0 and s.university_id is not distinct from (select university_id from me))
  select r.rk, coalesce(nullif(btrim(pr.student_code), ''), '—'), r.best_score, r.best, r.student_id = auth.uid()
  from r join public.profiles pr on pr.id = r.student_id
  where public.quest_world_ok(p_world) and (r.rk <= 300 or r.student_id = auth.uid())
  order by r.rk
  limit 301
$$;

drop function if exists public.quest_top();
create or replace function public.quest_top()
returns table (world uuid, student_id uuid, name text, code text, track text, score int, best int, runs int, losses int)
language sql stable security definer set search_path = public as $$
  select x.world, x.student_id, x.full_name, x.student_code, x.track, x.best_score, x.best, x.runs, x.losses from (
    select st.world, st.student_id, p.full_name, p.student_code, coalesce(u.short, u.name) track, st.best_score, st.best, st.runs, st.losses,
      row_number() over (partition by st.world order by st.best_score desc, st.best desc, st.best_score_at nulls last, st.student_id) rn
    from public.quest_state st join public.profiles p on p.id = st.student_id and not p.is_test
    left join public.universities u on u.id = p.university_id
    where st.runs > 0 and (public.is_admin() or (st.world <> public.quest_academy() and public.owns_subject(st.world)))) x
  where x.rn <= 50
  order by x.world, x.best_score desc, x.best desc
$$;

revoke execute on function public.quest_end(uuid) from public, anon, authenticated;
grant execute on function public.quest_end(uuid) to service_role;
revoke execute on function public.quest_worlds(), public.quest_begin(uuid), public.quest_door(uuid), public.quest_answer(uuid, uuid, int),
  public.quest_clear(uuid, int), public.quest_lose(uuid), public.quest_board(uuid), public.quest_top() from public, anon;
grant execute on function public.quest_worlds(), public.quest_begin(uuid), public.quest_door(uuid), public.quest_answer(uuid, uuid, int),
  public.quest_clear(uuid, int), public.quest_lose(uuid), public.quest_board(uuid), public.quest_top()
  to authenticated, service_role;

notify pgrst, 'reload schema';
