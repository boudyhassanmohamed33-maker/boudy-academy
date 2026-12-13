-- ================================================================
-- Exams, team contacts, Thanaweya Amma starter courses,
-- and teachers see only the students of their own courses.
-- Safe to run more than once.
-- ================================================================

-- ============ 1) office contacts (admin only) ============
create table if not exists public.team_contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  job text check (job is null or char_length(job) <= 80),
  phone text not null check (phone ~ '^\+?[0-9 ]{6,20}$'),
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now()
);
alter table public.team_contacts enable row level security;
drop policy if exists tc_admin on public.team_contacts;
create policy tc_admin on public.team_contacts for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ============ 2) exams ============
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  instructions text check (instructions is null or char_length(instructions) <= 2000),
  opens_at timestamptz,
  closes_at timestamptz,
  duration_min int check (duration_min is null or duration_min between 1 and 600),
  published boolean not null default false,
  anti_cheat boolean not null default false,
  show_answers boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (closes_at is null or opens_at is null or closes_at > opens_at)
);
create index if not exists exams_subject on public.exams (subject_id, created_at desc);

create table if not exists public.exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  position int not null default 0,
  kind text not null check (kind in ('mcq','essay')),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  choices text[],
  points numeric(6,2) not null default 1 check (points > 0 and points <= 100),
  check ((kind = 'mcq' and choices is not null and cardinality(choices) between 2 and 8)
      or (kind = 'essay' and choices is null))
);
create index if not exists exam_questions_exam on public.exam_questions (exam_id, position);

-- the right choice of each MCQ question (index from 0); kept apart so students can't read it while answering
create table if not exists public.exam_keys (
  question_id uuid primary key references public.exam_questions(id) on delete cascade,
  correct int not null check (correct between 0 and 7)
);

create table if not exists public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  deadline timestamptz,
  submitted_at timestamptz,
  status text not null default 'in_progress' check (status in ('in_progress','submitted','graded')),
  late boolean not null default false,
  auto_score numeric(8,2),
  manual_score numeric(8,2),
  total numeric(8,2),
  max_score numeric(8,2),
  feedback text check (feedback is null or char_length(feedback) <= 2000),
  graded_by uuid references public.profiles(id) on delete set null,
  graded_at timestamptz,
  unique (exam_id, student_id)
);
create index if not exists exam_attempts_student on public.exam_attempts (student_id);

create table if not exists public.exam_responses (
  attempt_id uuid not null references public.exam_attempts(id) on delete cascade,
  question_id uuid not null references public.exam_questions(id) on delete cascade,
  choice int,
  answer text check (answer is null or char_length(answer) <= 10000),
  correct boolean,
  points numeric(6,2),
  feedback text check (feedback is null or char_length(feedback) <= 2000),
  primary key (attempt_id, question_id)
);

alter table public.exams enable row level security;
alter table public.exam_questions enable row level security;
alter table public.exam_keys enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.exam_responses enable row level security;

-- may this student see this exam? (published, course open to them)
create or replace function public.exam_visible(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select e.published and public.me_active()
      and public.has_subject_access(auth.uid(), e.subject_id)
    from public.exams e where e.id = p_exam), false)
$$;

-- may the signed-in staff member manage this exam? (admin, or a teacher of its course)
create or replace function public.owns_exam(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.owns_subject(e.subject_id) from public.exams e where e.id = p_exam), false)
$$;

drop policy if exists ex_read on public.exams;
drop policy if exists ex_write on public.exams;
create policy ex_read on public.exams for select to authenticated using (public.owns_subject(subject_id) or public.exam_visible(id));
create policy ex_write on public.exams for all to authenticated using (public.owns_subject(subject_id)) with check (public.owns_subject(subject_id));

-- questions: staff of the course; a student only after starting the exam (the timer runs from there)
drop policy if exists exq_read on public.exam_questions;
drop policy if exists exq_write on public.exam_questions;
create policy exq_read on public.exam_questions for select to authenticated using (
  public.owns_exam(exam_id)
  or (public.exam_visible(exam_id) and exists (select 1 from public.exam_attempts a where a.exam_id = exam_questions.exam_id and a.student_id = auth.uid())));
create policy exq_write on public.exam_questions for all to authenticated using (public.owns_exam(exam_id)) with check (public.owns_exam(exam_id));

-- keys: staff; a student only after handing in, when the exam shows answers and has closed (or has no closing time)
drop policy if exists exk_read on public.exam_keys;
drop policy if exists exk_write on public.exam_keys;
create policy exk_read on public.exam_keys for select to authenticated using (
  exists (select 1 from public.exam_questions q join public.exams e on e.id = q.exam_id
          where q.id = exam_keys.question_id
            and (public.owns_subject(e.subject_id)
                 or (e.show_answers and (e.closes_at is null or e.closes_at <= now()) and public.me_active()
                     and exists (select 1 from public.exam_attempts a where a.exam_id = e.id and a.student_id = auth.uid() and a.status <> 'in_progress')))));
create policy exk_write on public.exam_keys for all to authenticated using (
  exists (select 1 from public.exam_questions q where q.id = exam_keys.question_id and public.owns_exam(q.exam_id)))
  with check (exists (select 1 from public.exam_questions q where q.id = exam_keys.question_id and public.owns_exam(q.exam_id)));

-- attempts and answers: the student reads their own; staff of the course read them and may reset (delete) an attempt.
-- Writing goes only through start_exam / submit_exam / grade_attempt below.
drop policy if exists exa_read on public.exam_attempts;
drop policy if exists exa_del on public.exam_attempts;
create policy exa_read on public.exam_attempts for select to authenticated using (student_id = auth.uid() or public.owns_exam(exam_id));
create policy exa_del on public.exam_attempts for delete to authenticated using (public.owns_exam(exam_id));
drop policy if exists exr_read on public.exam_responses;
create policy exr_read on public.exam_responses for select to authenticated using (
  exists (select 1 from public.exam_attempts a where a.id = exam_responses.attempt_id and (a.student_id = auth.uid() or public.owns_exam(a.exam_id))));

-- start (or continue) the signed-in student's attempt; returns its id
create or replace function public.start_exam(p_exam uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare e record; aid uuid; dl timestamptz;
begin
  select * into e from public.exams where id = p_exam;
  if e is null or not public.exam_visible(p_exam) then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student') then raise exception 'students only'; end if;
  select id into aid from public.exam_attempts where exam_id = p_exam and student_id = auth.uid();
  if aid is not null then return aid; end if;
  if e.opens_at is not null and now() < e.opens_at then raise exception 'not open yet'; end if;
  if e.closes_at is not null and now() >= e.closes_at then raise exception 'closed'; end if;
  dl := case when e.duration_min is null then e.closes_at
             else least(now() + make_interval(mins => e.duration_min), coalesce(e.closes_at, 'infinity'::timestamptz)) end;
  insert into public.exam_attempts (exam_id, student_id, deadline) values (p_exam, auth.uid(), dl)
  on conflict (exam_id, student_id) do nothing returning id into aid;
  if aid is null then select id into aid from public.exam_attempts where exam_id = p_exam and student_id = auth.uid(); end if;
  return aid;
end $$;

-- hand in: p_answers = { "<question id>": {"choice": 2} | {"text": "..."} }. MCQ marked at once.
create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a record; q record; k int; v jsonb; ch int; ok boolean; auto numeric := 0; mx numeric := 0; essays int := 0;
begin
  select * into a from public.exam_attempts where id = p_attempt for update;
  if a is null or a.student_id <> auth.uid() or not public.me_active() then raise exception 'not allowed'; end if;
  if a.status <> 'in_progress' then raise exception 'already submitted'; end if;
  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then raise exception 'bad answers'; end if;
  for q in select * from public.exam_questions where exam_id = a.exam_id loop
    mx := mx + q.points;
    v := coalesce(p_answers, '{}'::jsonb) -> q.id::text;
    if q.kind = 'mcq' then
      ch := null;
      begin ch := (v->>'choice')::int; exception when others then ch := null; end;
      if ch is not null and (ch < 0 or ch >= cardinality(q.choices)) then ch := null; end if;
      select correct into k from public.exam_keys where question_id = q.id;
      ok := ch is not null and k is not null and ch = k;
      if ok then auto := auto + q.points; end if;
      insert into public.exam_responses (attempt_id, question_id, choice, correct, points)
      values (a.id, q.id, ch, ok, case when ok then q.points else 0 end);
    else
      essays := essays + 1;
      insert into public.exam_responses (attempt_id, question_id, answer)
      values (a.id, q.id, nullif(left(btrim(coalesce(v->>'text', '')), 10000), ''));
    end if;
  end loop;
  update public.exam_attempts set
    submitted_at = now(),
    late = (deadline is not null and now() > deadline + interval '2 minutes'),
    auto_score = auto, max_score = mx,
    status = case when essays = 0 then 'graded' else 'submitted' end,
    manual_score = case when essays = 0 then 0 else null end,
    total = case when essays = 0 then auto else null end,
    graded_at = case when essays = 0 then now() else null end
  where id = a.id;
  return jsonb_build_object('status', case when essays = 0 then 'graded' else 'submitted' end, 'auto', auto, 'max', mx);
end $$;

-- staff mark the essay answers: p_grades = { "<question id>": {"points": 3, "feedback": "..."} }
create or replace function public.grade_attempt(p_attempt uuid, p_grades jsonb, p_feedback text) returns void
language plpgsql security definer set search_path = public as $$
declare a record; r record; v jsonb; pts numeric; man numeric := 0;
begin
  select * into a from public.exam_attempts where id = p_attempt for update;
  if a is null or not public.owns_exam(a.exam_id) then raise exception 'not allowed'; end if;
  if a.status = 'in_progress' then raise exception 'not submitted'; end if;
  for r in select x.question_id, q.points from public.exam_responses x join public.exam_questions q on q.id = x.question_id
           where x.attempt_id = a.id and q.kind = 'essay' loop
    v := coalesce(p_grades, '{}'::jsonb) -> r.question_id::text;
    pts := null;
    begin pts := (v->>'points')::numeric; exception when others then pts := null; end;
    pts := greatest(0, least(coalesce(pts, 0), r.points));
    man := man + pts;
    update public.exam_responses set points = pts,
      feedback = nullif(left(btrim(coalesce(v->>'feedback', '')), 2000), '')
    where attempt_id = a.id and question_id = r.question_id;
  end loop;
  update public.exam_attempts set manual_score = man, total = coalesce(auto_score, 0) + man, status = 'graded',
    feedback = nullif(left(btrim(coalesce(p_feedback, '')), 2000), ''), graded_by = auth.uid(), graded_at = now()
  where id = a.id;
end $$;

-- ============ 3) teachers and assistants see only the students they work with ============
-- (the admin sees everyone; staff see each other's names)
create or replace function public.staff_sees_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and (
       exists (select 1 from public.access_overrides o where o.student_id = p_student and public.staff_has_subject(auth.uid(), o.subject_id))
    or exists (select 1 from public.subscriptions s where s.student_id = p_student and public.staff_has_subject(auth.uid(), s.subject_id))
    or exists (select 1 from public.payments y where y.student_id = p_student and public.staff_has_subject(auth.uid(), y.subject_id))
    or exists (select 1 from public.chats c where c.student_id = p_student and public.staff_can_chat(auth.uid(), c.subject_id))
    or exists (select 1 from public.exam_attempts t join public.exams e on e.id = t.exam_id
               where t.student_id = p_student and public.staff_has_subject(auth.uid(), e.subject_id)))
$$;

drop policy if exists prof_self_read on public.profiles;
create policy prof_self_read on public.profiles for select to authenticated using (
  id = auth.uid() or public.is_admin()
  or (role <> 'student' and public.is_staff())
  or (role = 'student' and public.staff_sees_student(id)));

-- ============ 4) Thanaweya Amma starter courses (hidden from students until you show them) ============
do $$
declare sch uuid; adm uuid; n text; c text; i int := 0;
  names text[] := array['Arabic','English','Second Foreign Language','Physics','Chemistry','Biology',
    'Pure Mathematics','Applied Mathematics','Geology and Environmental Sciences','History','Geography',
    'Philosophy and Logic','Psychology and Sociology'];
  colors text[] := array['#023344','#0b5f80','#7a3e9d','#fc7300','#0b7a4b','#2e7d32','#1f4e9e','#c24f00','#6d4c41','#8d2f2f','#00796b','#455a64','#ad1457'];
begin
  select id into sch from public.universities where kind = 'school' order by created_at limit 1;
  select id into adm from public.profiles where role = 'admin' order by created_at limit 1;
  if sch is null or adm is null then return; end if;
  foreach n in array names loop
    i := i + 1;
    if not exists (select 1 from public.subjects where university_id = sch and lower(btrim(name)) = lower(n)) then
      insert into public.subjects (university_id, teacher_id, name, color, published) values (sch, adm, n, colors[i], false);
    end if;
  end loop;
end $$;

-- ============ 5) rights ============
grant all on public.team_contacts, public.exams, public.exam_questions, public.exam_keys, public.exam_attempts, public.exam_responses to authenticated, service_role;
revoke all on public.team_contacts, public.exams, public.exam_questions, public.exam_keys, public.exam_attempts, public.exam_responses from anon;
revoke execute on function public.exam_visible(uuid) from public, anon;
revoke execute on function public.owns_exam(uuid) from public, anon;
revoke execute on function public.start_exam(uuid) from public, anon;
revoke execute on function public.submit_exam(uuid, jsonb) from public, anon;
revoke execute on function public.grade_attempt(uuid, jsonb, text) from public, anon;
revoke execute on function public.staff_sees_student(uuid) from public, anon;
grant execute on function public.exam_visible(uuid) to authenticated, service_role;
grant execute on function public.owns_exam(uuid) to authenticated, service_role;
grant execute on function public.start_exam(uuid) to authenticated, service_role;
grant execute on function public.submit_exam(uuid, jsonb) to authenticated, service_role;
grant execute on function public.grade_attempt(uuid, jsonb, text) to authenticated, service_role;
grant execute on function public.staff_sees_student(uuid) to authenticated, service_role;
