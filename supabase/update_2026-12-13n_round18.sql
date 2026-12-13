-- BoUdy Academy, update 13n (round 18). Safe to run more than once. Run after 13m.
-- Names shown in plain letters, pinned courses on "My teaching", the teacher / academy split for Finances,
-- homework / solution slots on each lecture, school exams before the next lecture, and homework hand-ins.

-- ===== 1) names: fancy Unicode letters (full-width, "monospace" styles) become plain letters =====
create or replace function public.clean_full_name() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.full_name is not null then
    new.full_name := left(btrim(regexp_replace(normalize(new.full_name, NFKC), '\s+', ' ', 'g')), 120);
  end if;
  return new;
end $$;
drop trigger if exists profiles_clean_name on public.profiles;
create trigger profiles_clean_name before insert or update of full_name on public.profiles
  for each row execute function public.clean_full_name();
-- fix the names already saved (only rows that change)
update public.profiles set full_name = full_name
  where full_name is not null and full_name is distinct from btrim(regexp_replace(normalize(full_name, NFKC), '\s+', ' ', 'g'));

-- ===== 2) courses the admin pinned for quick access (My teaching) =====
create table if not exists public.staff_pins (
  staff_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, subject_id)
);
alter table public.staff_pins enable row level security;
drop policy if exists sp_own on public.staff_pins;
create policy sp_own on public.staff_pins for all to authenticated
  using (staff_id = auth.uid()) with check (staff_id = auth.uid() and public.is_staff());
revoke all on public.staff_pins from anon;
grant select, insert, delete on public.staff_pins to authenticated;
grant all on public.staff_pins to service_role;

-- ===== 3) the teacher's share of what students paid (the rest is the academy's) =====
-- one row with no teacher and no course = the academy default; a row per teacher; a row per course (wins over the teacher's)
create table if not exists public.revenue_shares (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete cascade,
  teacher_percent numeric(5,2) not null check (teacher_percent >= 0 and teacher_percent <= 100),
  updated_by uuid references public.profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  constraint revenue_shares_one_scope check (staff_id is null or subject_id is null)
);
create unique index if not exists revenue_shares_scope on public.revenue_shares
  (coalesce(staff_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(subject_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table public.revenue_shares enable row level security;
drop policy if exists rs_read on public.revenue_shares;
drop policy if exists rs_write on public.revenue_shares;
-- the admin sees every share; a teacher sees the default, their own and their courses' share (to see what they earn)
create policy rs_read on public.revenue_shares for select to authenticated using (
  public.is_admin() or (staff_id is null and subject_id is null) or staff_id = auth.uid()
  or (subject_id is not null and public.owns_subject(subject_id)));
create policy rs_write on public.revenue_shares for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.revenue_shares from anon;
grant select, insert, update, delete on public.revenue_shares to authenticated;
grant all on public.revenue_shares to service_role;
-- the academy default: 70% to the teacher, 30% to the academy (the admin can change it)
insert into public.revenue_shares (staff_id, subject_id, teacher_percent, updated_by)
  select null, null, 70, null
  where not exists (select 1 from public.revenue_shares where staff_id is null and subject_id is null);

-- ============ 4) each lecture: homework, homework solution, solution video ============
alter table public.content_items drop constraint if exists content_items_kind_check;
alter table public.content_items add constraint content_items_kind_check check (kind in
  ('video','sheet','solution_pdf','solution_video','questions','answers','homework','homework_solution','homework_video'));

-- reviews and exams can belong to one lecture (shown with that lecture)
alter table public.reviews add column if not exists lesson_id uuid references public.lessons(id) on delete set null;
alter table public.exams add column if not exists lesson_id uuid references public.lessons(id) on delete set null;
create index if not exists exams_lesson on public.exams (lesson_id) where lesson_id is not null;
create index if not exists reviews_lesson on public.reviews (lesson_id) where lesson_id is not null;
-- the teacher can ask students to hand in work on a lecture (university: off unless the teacher turns it on)
alter table public.lessons add column if not exists ask_submit boolean not null default false;

-- ============ 5) school students: the exam of a lecture comes before the next lecture ============
-- For Thanaweya Amma and preparatory courses only. Returns the earlier lecture whose exam the student
-- still has to take, or null. A closed exam that can no longer be taken does not block.
create or replace function public.lesson_exam_block(p_student uuid, p_lesson uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select pl.id
  from public.lessons l
  join public.subjects s on s.id = l.subject_id
  join public.universities u on u.id = s.university_id
  join public.lessons pl on pl.subject_id = l.subject_id and pl.position < l.position
  join public.exams e on e.lesson_id = pl.id and e.published
  where l.id = p_lesson and u.kind in ('school','prep')
    and (auth.uid() is null or auth.uid() = p_student or public.is_staff())
    and (e.closes_at is null or e.closes_at > now())
    and not exists (select 1 from public.exam_attempts a where a.exam_id = e.id and a.student_id = p_student
                    and a.status in ('submitted','graded'))
  order by pl.position desc
  limit 1
$$;
revoke execute on function public.lesson_exam_block(uuid, uuid) from public, anon;
grant execute on function public.lesson_exam_block(uuid, uuid) to authenticated, service_role;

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
  if ok and public.lesson_exam_block(p_student, p_lesson) is not null then return false; end if;
  return ok;
end $$;
revoke execute on function public.can_view_lesson(uuid, uuid) from public, anon;

-- ============ 6) hand in homework ============
-- school students: on every lecture they can open; university students: only where the teacher asks for a hand-in
create or replace function public.can_submit_lesson(p_student uuid, p_lesson uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (p_student = auth.uid() or auth.uid() is null)
      and (select role from public.profiles where id = p_student) = 'student'
      and public.can_view_lesson(p_student, l.id)
      and (u.kind in ('school','prep') or l.ask_submit)
    from public.lessons l join public.subjects s on s.id = l.subject_id join public.universities u on u.id = s.university_id
    where l.id = p_lesson), false)
$$;
revoke execute on function public.can_submit_lesson(uuid, uuid) from public, anon;
grant execute on function public.can_submit_lesson(uuid, uuid) to authenticated, service_role;

create table if not exists public.lesson_submissions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  body text check (body is null or char_length(body) <= 2000),
  files text[] not null default '{}' check (cardinality(files) <= 10),
  status text not null default 'sent' check (status in ('sent','seen','returned')),
  mark text check (mark is null or char_length(mark) <= 40),
  feedback text check (feedback is null or char_length(feedback) <= 2000),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (body is not null or cardinality(files) > 0)
);
create index if not exists lesson_submissions_lesson on public.lesson_submissions (lesson_id, created_at desc);
create index if not exists lesson_submissions_student on public.lesson_submissions (student_id, created_at desc);
create index if not exists lesson_submissions_subject on public.lesson_submissions (subject_id, status, created_at desc);
alter table public.lesson_submissions enable row level security;
drop policy if exists ls_read on public.lesson_submissions;
drop policy if exists ls_ins on public.lesson_submissions;
drop policy if exists ls_del on public.lesson_submissions;
create policy ls_read on public.lesson_submissions for select to authenticated
  using (student_id = auth.uid() or public.owns_subject(subject_id) or public.staff_can('grade', subject_id));
create policy ls_ins on public.lesson_submissions for insert to authenticated
  with check (student_id = auth.uid() and status = 'sent' and mark is null and feedback is null and reviewed_by is null
    and subject_id = (select l.subject_id from public.lessons l where l.id = lesson_id)
    and public.can_submit_lesson(auth.uid(), lesson_id)
    and not exists (select 1 from unnest(files) f where f !~ ('^' || auth.uid()::text || '/' || lesson_id::text || '/[0-9a-f-]{36}\.(jpg|pdf)$')));
-- a student can take back a hand-in the teacher has not looked at yet
create policy ls_del on public.lesson_submissions for delete to authenticated
  using (student_id = auth.uid() and status = 'sent');
revoke all on public.lesson_submissions from anon;
grant select, insert, delete on public.lesson_submissions to authenticated;
grant all on public.lesson_submissions to service_role;

-- the teacher (or an assistant allowed to grade) marks a hand-in
create or replace function public.review_submission(p_id uuid, p_status text, p_mark text, p_feedback text) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.lesson_submissions where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if not (public.owns_subject(s.subject_id) or public.staff_can('grade', s.subject_id)) then raise exception 'not allowed'; end if;
  if p_status not in ('seen','returned') then raise exception 'bad status'; end if;
  update public.lesson_submissions set status = p_status,
    mark = nullif(left(btrim(coalesce(p_mark, '')), 40), ''),
    feedback = nullif(left(btrim(coalesce(p_feedback, '')), 2000), ''),
    reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_id;
end $$;
revoke execute on function public.review_submission(uuid, text, text, text) from public, anon;
grant execute on function public.review_submission(uuid, text, text, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('submissions', 'submissions', false, 10485760, array['image/jpeg','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists sub_files_ins on storage.objects;
create policy sub_files_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'submissions' and (storage.foldername(name))[1] = auth.uid()::text
  and public.can_submit_lesson(auth.uid(), ((storage.foldername(name))[2])::uuid));
