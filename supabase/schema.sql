-- BoUdy Academy database
-- Paste this whole file in Supabase > SQL Editor > New query > Run (once).

create extension if not exists pgcrypto;

-- ============ tables ============
create table if not exists public.universities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short text,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text unique,
  email text,
  role text not null default 'student' check (role in ('student','teacher','admin')),
  blocked boolean not null default false,
  university_id uuid references public.universities(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  name text not null,
  name_en text,
  code text,
  color text not null default '#023344',
  month_price numeric(10,2) not null default 0 check (month_price >= 0),
  term_months int not null default 4 check (term_months between 1 and 12),
  term_discount int not null default 0 check (term_discount between 0 and 90),
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  position int not null default 1,
  title text not null,
  description text,
  duration_min int,
  bunny_video_id text,
  solution_video_id text,
  pdf_path text,
  solution_path text,
  chapters jsonb not null default '[]'::jsonb,
  free_preview boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  kind text not null check (kind in ('quiz','mid','final')),
  title text not null,
  bunny_video_id text,
  pdf_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  kind text not null check (kind in ('book','bank')),
  title text not null,
  file_path text,
  created_at timestamptz not null default now()
);

-- video links (YouTube unlisted / Google Drive). In their own tables so a student can never
-- read a link straight from the database: the server hands one out only after checking access.
create table if not exists public.lesson_videos (
  lesson_id uuid primary key references public.lessons(id) on delete cascade,
  video_url text,
  solution_url text,
  pdf_url text,          -- Google Drive link to the lesson PDF (free option instead of uploading)
  solution_pdf_url text  -- Google Drive link to the solution PDF
);
create table if not exists public.review_videos (
  review_id uuid primary key references public.reviews(id) on delete cascade,
  video_url text,
  pdf_url text
);
create table if not exists public.material_links (
  material_id uuid primary key references public.materials(id) on delete cascade,
  file_url text
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  plan text not null check (plan in ('month','term')),
  amount numeric(10,2) not null,
  special_reference text not null unique,
  method text not null default 'paymob' check (method in ('paymob','manual')),
  sender text,           -- manual: the wallet number / InstaPay name the student paid from
  receipt_path text,     -- manual: screenshot of the transfer (private bucket "receipts")
  paymob_order_id text,
  paymob_transaction_id text,
  status text not null default 'pending' check (status in ('pending','paid','failed','rejected')),
  review_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now()
);
create index if not exists payments_pending on public.payments(status, method, created_at);

-- where students send money for each teacher's subjects (shown on the subject page)
create table if not exists public.pay_settings (
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  vodafone_cash text,
  instapay text,
  note text,
  updated_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  plan text not null check (plan in ('month','term','manual')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  payment_id uuid references public.payments(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists subscriptions_lookup on public.subscriptions(student_id, subject_id, ends_at);

-- teacher's per-student control: open or lock a whole subject or one lesson
create table if not exists public.access_overrides (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  -- open = may enter the subject (lectures still need opening one by one); all = subject and every lecture; locked = closed
  state text not null check (state in ('open','locked','all')),
  created_at timestamptz not null default now(),
  unique nulls not distinct (student_id, subject_id, lesson_id),
  constraint access_overrides_all_subject_only check (state <> 'all' or lesson_id is null)
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  body text not null default '',
  image_path text,
  want text not null default 'text' check (want in ('text','voice','video')),
  status text not null default 'open' check (status in ('open','answered')),
  created_at timestamptz not null default now()
);

create table if not exists public.answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  staff_id uuid not null references public.profiles(id),
  body text,
  media_path text,
  media_kind text check (media_kind in ('voice','video')),
  created_at timestamptz not null default now()
);

-- ============ helper functions ============
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('teacher','admin') from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.owns_subject(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists(select 1 from public.subjects where id = sid and teacher_id = auth.uid())
$$;

-- does this student have an active subscription (or an "open" override) on the subject?
create or replace function public.has_subject_access(p_student uuid, p_subject uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare ov text;
begin
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  if exists(select 1 from public.profiles where id = p_student and blocked) then return false; end if;
  select state into ov from public.access_overrides
    where student_id = p_student and subject_id = p_subject and lesson_id is null;
  if ov = 'locked' then return false; end if;
  if ov in ('open','all') then return true; end if;
  return exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = p_subject and now() between starts_at and ends_at);
end $$;

-- Two levels for a student:
-- 1) entering the subject: the teacher opens the subject for the student (or an active subscription);
-- 2) each lecture: inside an opened subject a lecture opens only when the teacher opens it
--    (or opened "all lectures", or the student has an active subscription, or the lecture is marked free for everyone).
create or replace function public.can_view_lesson(p_student uuid, p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare l record; r text; lov text; sov text;
begin
  -- a signed-in user may only ask about themselves (the server itself has no auth.uid())
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  select role into r from public.profiles where id = p_student and not blocked;
  if r is null then return false; end if;
  select * into l from public.lessons where id = p_lesson;
  if l is null then return false; end if;
  if r in ('teacher','admin') then return true; end if;
  select state into lov from public.access_overrides
    where student_id = p_student and lesson_id = p_lesson;
  if lov = 'locked' then return false; end if;
  if not public.has_subject_access(p_student, l.subject_id) then return false; end if;
  select state into sov from public.access_overrides
    where student_id = p_student and subject_id = l.subject_id and lesson_id is null;
  if sov = 'all' or lov = 'open' then return true; end if;
  if exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = l.subject_id and now() between starts_at and ends_at) then return true; end if;
  return l.free_preview;
end $$;

-- teacher approves a manual transfer: one step, checked in the database
-- (only the subject's teacher or the admin; the subscription starts when the current one ends)
create or replace function public.approve_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p record; months int; st timestamptz;
begin
  select * into p from public.payments where id = p_payment for update;
  if p is null then raise exception 'not found'; end if;
  if auth.uid() is null or not public.owns_subject(p.subject_id) then raise exception 'not allowed'; end if;
  if p.status <> 'pending' then raise exception 'already handled'; end if;
  select case when p.plan = 'term' then term_months else 1 end into months from public.subjects where id = p.subject_id;
  select greatest(now(), coalesce(max(ends_at), now())) into st from public.subscriptions
    where student_id = p.student_id and subject_id = p.subject_id;
  insert into public.subscriptions (student_id, subject_id, plan, starts_at, ends_at, payment_id)
    values (p.student_id, p.subject_id, p.plan, st, st + make_interval(months => coalesce(months, 1)), p.id);
  update public.payments set status = 'paid', reviewed_by = auth.uid(), reviewed_at = now() where id = p.id;
end $$;

create or replace function public.reject_payment(p_payment uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select * into p from public.payments where id = p_payment for update;
  if p is null then raise exception 'not found'; end if;
  if auth.uid() is null or not public.owns_subject(p.subject_id) then raise exception 'not allowed'; end if;
  if p.status <> 'pending' then raise exception 'already handled'; end if;
  update public.payments set status = 'rejected', review_note = left(coalesce(p_note, ''), 300),
    reviewed_by = auth.uid(), reviewed_at = now() where id = p.id;
end $$;
revoke execute on function public.approve_payment(uuid) from public, anon;
revoke execute on function public.reject_payment(uuid, text) from public, anon;
grant execute on function public.approve_payment(uuid) to authenticated;
grant execute on function public.reject_payment(uuid, text) to authenticated;

-- new sign-ups are ALWAYS students; teachers are made by the admin only
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone, email, role)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name',''),
          nullif(new.raw_user_meta_data->>'phone',''),
          lower(new.email),
          'student');
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- students can edit their own name / university, never their role or block state
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked and not public.is_staff() then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone and not public.is_staff() then raise exception 'not allowed'; end if;
    -- the teacher opens subjects by email, so nobody but the admin may change the email on a profile
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before update on public.profiles
  for each row execute function public.protect_profile();

-- ============ row level security ============
alter table public.universities enable row level security;
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.lessons enable row level security;
alter table public.reviews enable row level security;
alter table public.materials enable row level security;
alter table public.lesson_videos enable row level security;
alter table public.review_videos enable row level security;
alter table public.material_links enable row level security;
alter table public.pay_settings enable row level security;
alter table public.payments enable row level security;
alter table public.subscriptions enable row level security;
alter table public.access_overrides enable row level security;
alter table public.questions enable row level security;
alter table public.answers enable row level security;

-- universities: everyone signed in can read, staff edit
create policy uni_read on public.universities for select to authenticated using (true);
create policy uni_staff on public.universities for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- profiles
create policy prof_self_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
create policy prof_self_update on public.profiles for update to authenticated using (id = auth.uid() or public.is_staff()) with check (id = auth.uid() or public.is_staff());

-- catalog (titles, prices). File paths alone are useless: files sit in a private bucket.
create policy subj_read on public.subjects for select to authenticated using (published or public.owns_subject(id));
create policy subj_ins on public.subjects for insert to authenticated with check (public.is_staff() and (teacher_id = auth.uid() or public.is_admin()));
create policy subj_upd on public.subjects for update to authenticated using (public.owns_subject(id)) with check (public.owns_subject(id));
create policy subj_del on public.subjects for delete to authenticated using (public.owns_subject(id));

create policy les_read on public.lessons for select to authenticated using (true);
create policy les_write on public.lessons for all to authenticated using (public.owns_subject(subject_id)) with check (public.owns_subject(subject_id));
create policy rev_read on public.reviews for select to authenticated using (true);
create policy rev_write on public.reviews for all to authenticated using (public.owns_subject(subject_id)) with check (public.owns_subject(subject_id));
create policy mat_read on public.materials for select to authenticated using (true);
create policy mat_write on public.materials for all to authenticated using (public.owns_subject(subject_id)) with check (public.owns_subject(subject_id));

-- video links: only the subject's teacher (and the admin). Students: no access at all.
create policy lv_staff on public.lesson_videos for all to authenticated
  using (public.owns_subject((select l.subject_id from public.lessons l where l.id = lesson_id)))
  with check (public.owns_subject((select l.subject_id from public.lessons l where l.id = lesson_id)));
create policy rv_staff on public.review_videos for all to authenticated
  using (public.owns_subject((select r.subject_id from public.reviews r where r.id = review_id)))
  with check (public.owns_subject((select r.subject_id from public.reviews r where r.id = review_id)));
create policy ml_staff on public.material_links for all to authenticated
  using (public.owns_subject((select m.subject_id from public.materials m where m.id = material_id)))
  with check (public.owns_subject((select m.subject_id from public.materials m where m.id = material_id)));

-- money: students read their own; payment requests are written by the server only,
-- and approved only through approve_payment() by the subject's own teacher
create policy pay_read on public.payments for select to authenticated using (student_id = auth.uid() or public.owns_subject(subject_id));
create policy sub_read on public.subscriptions for select to authenticated using (student_id = auth.uid() or public.is_staff());
create policy sub_staff on public.subscriptions for all to authenticated using (public.owns_subject(subject_id)) with check (public.owns_subject(subject_id));

-- payment numbers: every signed-in student can read them (they are shown to pay); each teacher edits only their own
create policy ps_read on public.pay_settings for select to authenticated using (true);
create policy ps_write on public.pay_settings for all to authenticated
  using (teacher_id = auth.uid() and public.is_staff()) with check (teacher_id = auth.uid() and public.is_staff());

create policy ov_read on public.access_overrides for select to authenticated using (student_id = auth.uid() or public.is_staff());
-- a teacher opens / locks only their own subjects (the admin: all), and a lesson only inside its own subject
create policy ov_staff on public.access_overrides for all to authenticated
  using (public.owns_subject(subject_id))
  with check (public.owns_subject(subject_id)
    and (lesson_id is null or exists(select 1 from public.lessons l where l.id = lesson_id and l.subject_id = access_overrides.subject_id)));
create index if not exists profiles_email on public.profiles(email);

create policy q_read on public.questions for select to authenticated using (student_id = auth.uid() or public.is_staff());
create policy q_ins on public.questions for insert to authenticated with check (student_id = auth.uid());
create policy q_staff on public.questions for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy a_read on public.answers for select to authenticated using (
  public.is_staff() or exists(select 1 from public.questions q where q.id = question_id and q.student_id = auth.uid()));
create policy a_staff on public.answers for insert to authenticated with check (public.is_staff() and staff_id = auth.uid());

-- ============ storage (all private) ============
insert into storage.buckets (id, name, public) values
  ('content','content', false), ('questions','questions', false), ('answers','answers', false), ('receipts','receipts', false)
on conflict (id) do nothing;

-- content (PDFs, solutions, books, question banks): only staff upload; students get short signed links from the server
create policy content_staff_ins on storage.objects for insert to authenticated with check (bucket_id = 'content' and public.is_staff());
create policy content_staff_upd on storage.objects for update to authenticated using (bucket_id = 'content' and public.is_staff());
create policy content_staff_del on storage.objects for delete to authenticated using (bucket_id = 'content' and public.is_staff());
-- question photos: each student uploads only into a folder named with their own id
create policy q_img_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'questions' and (storage.foldername(name))[1] = auth.uid()::text);
-- transfer screenshots: each student uploads only into a folder named with their own id; the teacher sees them through the server
create policy rc_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
-- answers (voice / short video): staff only
create policy ans_ins on storage.objects for insert to authenticated with check (bucket_id = 'answers' and public.is_staff());

-- ============ starter data (edit or delete from the dashboard later) ============
insert into public.universities (name, short)
select * from (values
  ('Misr University for Science and Technology','MUST'),
  ('Cairo University','Cairo'),
  ('Ain Shams University','Ain Shams'),
  ('Helwan University','Helwan')) v(name, short)
where not exists (select 1 from public.universities);

-- ============ table and function rights for Supabase's API roles ============
-- (new Supabase projects may not grant these by default; row level security above still decides what each user sees)
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- payment approval stays closed to visitors who are not signed in
revoke execute on function public.approve_payment(uuid) from public, anon;
revoke execute on function public.reject_payment(uuid, text) from public, anon;

-- these two answer questions about any student, so only the server and signed-in users may call them
revoke execute on function public.has_subject_access(uuid, uuid) from public, anon;
revoke execute on function public.can_view_lesson(uuid, uuid) from public, anon;


-- ================================================================
-- Chats, full ban, two tracks and staff roles (same as update_2026-12-13b_chats_roles_tracks.sql)
-- ================================================================
-- ============ 1) two tracks ============
-- every "university" row is now either a real university (uni) or the single high-school row (school)
alter table public.universities add column if not exists kind text not null default 'uni';
alter table public.universities drop constraint if exists universities_kind_check;
alter table public.universities add constraint universities_kind_check check (kind in ('school','uni'));
create unique index if not exists universities_one_school on public.universities (kind) where kind = 'school';
insert into public.universities (name, short, kind)
select 'Thanaweya Amma', null, 'school'
where not exists (select 1 from public.universities where kind = 'school');

-- ============ 2) staff roles ============
-- admin = Boudy; teacher = high-school or university teacher (staff_track); assistant = answers student chats
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('student','teacher','assistant','admin'));
alter table public.profiles add column if not exists staff_track text;
alter table public.profiles drop constraint if exists profiles_staff_track_check;
alter table public.profiles add constraint profiles_staff_track_check check (staff_track is null or staff_track in ('school','uni'));

-- which subjects each teacher / assistant works on (set by the admin only)
create table if not exists public.staff_subjects (
  staff_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, subject_id)
);
-- a subject's main teacher is also listed here, so one place says who works on what
insert into public.staff_subjects (staff_id, subject_id)
select s.teacher_id, s.id from public.subjects s join public.profiles p on p.id = s.teacher_id and p.role = 'teacher'
on conflict do nothing;

-- ============ 3) helper functions (a suspended staff member or a banned student counts as nobody) ============
create or replace function public.me_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select not blocked from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('teacher','assistant','admin') and not blocked from public.profiles where id = auth.uid()), false)
$$;

-- teachers and the admin: may handle content and student access (assistants may not)
create or replace function public.is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('teacher','admin') and not blocked from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' and not blocked from public.profiles where id = auth.uid()), false)
$$;

-- does this staff member manage this subject's content? (admin: every subject; teacher: assigned subjects only)
create or replace function public.staff_has_subject(p_staff uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.blocked then false
      when p.role = 'admin' then true
      when p.role = 'teacher' then exists(select 1 from public.staff_subjects ss where ss.staff_id = p_staff and ss.subject_id = p_subject)
        or exists(select 1 from public.subjects s where s.id = p_subject and s.teacher_id = p_staff)
      else false end
    from public.profiles p where p.id = p_staff), false)
$$;

create or replace function public.owns_subject(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.staff_has_subject(auth.uid(), sid)
$$;

-- may this staff member read and answer chats of this subject?
-- admin: all; teacher: own subjects; assistant: assigned subjects, or every subject when none is assigned
create or replace function public.staff_can_chat(p_staff uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.blocked then false
      when p.role = 'admin' then true
      when p.role = 'teacher' then public.staff_has_subject(p_staff, p_subject)
      when p.role = 'assistant' then exists(select 1 from public.staff_subjects ss where ss.staff_id = p_staff and ss.subject_id = p_subject)
        or not exists(select 1 from public.staff_subjects ss where ss.staff_id = p_staff)
      else false end
    from public.profiles p where p.id = p_staff), false)
$$;

-- lessons: a teacher sees the lessons of their own subjects only; assistants are treated like anyone else
create or replace function public.can_view_lesson(p_student uuid, p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare l record; r text; lov text; sov text;
begin
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  select role into r from public.profiles where id = p_student and not blocked;
  if r is null then return false; end if;
  select * into l from public.lessons where id = p_lesson;
  if l is null then return false; end if;
  if r in ('teacher','admin') then return public.staff_has_subject(p_student, l.subject_id); end if;
  if r <> 'student' then return false; end if;
  select state into lov from public.access_overrides
    where student_id = p_student and lesson_id = p_lesson;
  if lov = 'locked' then return false; end if;
  if not public.has_subject_access(p_student, l.subject_id) then return false; end if;
  select state into sov from public.access_overrides
    where student_id = p_student and subject_id = l.subject_id and lesson_id is null;
  if sov = 'all' or lov = 'open' then return true; end if;
  if exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = l.subject_id and now() between starts_at and ends_at) then return true; end if;
  return l.free_preview;
end $$;

-- only the admin changes roles, bans, phone, email; everyone else may edit their own name and track / university
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone then raise exception 'not allowed'; end if;
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
    if new.staff_track is distinct from old.staff_track then raise exception 'not allowed'; end if;
  end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

-- ============ 4) chats (replace the old one-shot questions) ============
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  status text not null default 'open' check (status in ('open','ended')),
  ended_by uuid references public.profiles(id) on delete set null,
  ended_at timestamptz,
  waiting_since timestamptz,          -- set when the student writes, cleared when the team answers
  last_message_at timestamptz not null default now(),
  last_staff_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists chats_student on public.chats (student_id, last_message_at desc);
create index if not exists chats_subject on public.chats (subject_id, status);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_name text not null default '',
  from_staff boolean not null default false,
  kind text not null check (kind in ('text','image','voice')),
  body text check (body is null or char_length(body) <= 2000),
  file_path text,
  duration_sec int check (duration_sec is null or duration_sec between 0 and 125),
  created_at timestamptz not null default now(),
  constraint chat_messages_shape check (
    (kind = 'text' and body is not null and char_length(btrim(body)) > 0 and file_path is null)
    or (kind in ('image','voice') and file_path is not null and split_part(file_path, '/', 1) = chat_id::text and position('..' in file_path) = 0)
  )
);
create index if not exists chat_messages_chat on public.chat_messages (chat_id, created_at);
create index if not exists chat_messages_staff on public.chat_messages (sender_id, created_at) where from_staff;

-- may this signed-in user read this chat?
create or replace function public.can_read_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select
      (c.student_id = auth.uid() and public.me_active())
      or public.staff_can_chat(auth.uid(), c.subject_id)
    from public.chats c where c.id = p_chat), false)
$$;

-- may a student open a chat in this subject? (not banned, a student, and the subject is opened for them)
create or replace function public.student_can_chat(p_student uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.role = 'student' and not p.blocked from public.profiles p where p.id = p_student), false)
    and public.has_subject_access(p_student, p_subject)
$$;

-- may this signed-in user write in this chat now? (open chats only; ended chats are read-only for everyone)
create or replace function public.can_post_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.status = 'open' and (
      (c.student_id = auth.uid() and public.student_can_chat(auth.uid(), c.subject_id))
      or public.staff_can_chat(auth.uid(), c.subject_id))
    from public.chats c where c.id = p_chat), false)
$$;

-- at most 10 open chats per student
create or replace function public.chat_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.status := 'open'; new.ended_by := null; new.ended_at := null; new.waiting_since := null;
  new.last_message_at := now(); new.last_staff_at := null; new.title := btrim(new.title);
  if (select count(*) from public.chats where student_id = new.student_id and status = 'open') >= 10 then
    raise exception 'too many open chats';
  end if;
  return new;
end $$;
drop trigger if exists chat_before_insert on public.chats;
create trigger chat_before_insert before insert on public.chats
  for each row execute function public.chat_before_insert();

-- the sender's name and side are filled in by the database, never taken from the form
create or replace function public.chat_message_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare st uuid;
begin
  select student_id into st from public.chats where id = new.chat_id;
  new.from_staff := (new.sender_id is distinct from st);
  new.sender_name := coalesce((select split_part(full_name, ' ', 1) from public.profiles where id = new.sender_id), '');
  new.created_at := now();
  return new;
end $$;
drop trigger if exists chat_message_before_insert on public.chat_messages;
create trigger chat_message_before_insert before insert on public.chat_messages
  for each row execute function public.chat_message_before_insert();

create or replace function public.chat_message_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.from_staff then
    update public.chats set last_message_at = new.created_at, last_staff_at = new.created_at, waiting_since = null where id = new.chat_id;
  else
    update public.chats set last_message_at = new.created_at, waiting_since = coalesce(waiting_since, new.created_at) where id = new.chat_id;
  end if;
  return null;
end $$;
drop trigger if exists chat_message_after_insert on public.chat_messages;
create trigger chat_message_after_insert after insert on public.chat_messages
  for each row execute function public.chat_message_after_insert();

-- "end session": the team only; the chat stays visible but nobody can write in it any more
create or replace function public.end_chat(p_chat uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.chats where id = p_chat for update;
  if c is null then raise exception 'not found'; end if;
  if auth.uid() is null or not public.staff_can_chat(auth.uid(), c.subject_id) then raise exception 'not allowed'; end if;
  if c.status <> 'open' then return; end if;
  update public.chats set status = 'ended', ended_by = auth.uid(), ended_at = now(), waiting_since = null where id = p_chat;
end $$;

alter table public.chats enable row level security;
alter table public.chat_messages enable row level security;
alter table public.staff_subjects enable row level security;

drop policy if exists chat_read on public.chats;
drop policy if exists chat_ins on public.chats;
create policy chat_read on public.chats for select to authenticated
  using ((student_id = auth.uid() and public.me_active()) or public.staff_can_chat(auth.uid(), subject_id));
create policy chat_ins on public.chats for insert to authenticated
  with check (student_id = auth.uid() and public.student_can_chat(auth.uid(), subject_id));
-- no update / delete policy: status changes only through end_chat(), timestamps only through the triggers

drop policy if exists cm_read on public.chat_messages;
drop policy if exists cm_ins on public.chat_messages;
create policy cm_read on public.chat_messages for select to authenticated using (public.can_read_chat(chat_id));
create policy cm_ins on public.chat_messages for insert to authenticated
  with check (sender_id = auth.uid() and public.can_post_chat(chat_id));

drop policy if exists ss_read on public.staff_subjects;
drop policy if exists ss_admin on public.staff_subjects;
create policy ss_read on public.staff_subjects for select to authenticated using ((staff_id = auth.uid() and public.is_staff()) or public.is_admin());
create policy ss_admin on public.staff_subjects for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ============ 5) tighter rules everywhere (banned students and suspended staff get nothing) ============
drop policy if exists uni_read on public.universities;
drop policy if exists uni_staff on public.universities;
create policy uni_read on public.universities for select to authenticated using (public.me_active());
create policy uni_staff on public.universities for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists prof_self_read on public.profiles;
drop policy if exists prof_self_update on public.profiles;
create policy prof_self_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
create policy prof_self_update on public.profiles for update to authenticated
  using ((id = auth.uid() and not blocked) or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- subjects: only the admin creates, edits, assigns or deletes them; teachers fill in the content
drop policy if exists subj_read on public.subjects;
drop policy if exists subj_ins on public.subjects;
drop policy if exists subj_upd on public.subjects;
drop policy if exists subj_del on public.subjects;
create policy subj_read on public.subjects for select to authenticated using ((published and public.me_active()) or public.owns_subject(id));
create policy subj_ins on public.subjects for insert to authenticated with check (public.is_admin());
create policy subj_upd on public.subjects for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy subj_del on public.subjects for delete to authenticated using (public.is_admin());

drop policy if exists les_read on public.lessons;
drop policy if exists rev_read on public.reviews;
drop policy if exists mat_read on public.materials;
create policy les_read on public.lessons for select to authenticated using (public.me_active());
create policy rev_read on public.reviews for select to authenticated using (public.me_active());
create policy mat_read on public.materials for select to authenticated using (public.me_active());

drop policy if exists sub_read on public.subscriptions;
create policy sub_read on public.subscriptions for select to authenticated
  using ((student_id = auth.uid() and public.me_active()) or public.is_teacher());

drop policy if exists ps_write on public.pay_settings;
create policy ps_write on public.pay_settings for all to authenticated
  using (teacher_id = auth.uid() and public.is_teacher()) with check (teacher_id = auth.uid() and public.is_teacher());

drop policy if exists ov_read on public.access_overrides;
create policy ov_read on public.access_overrides for select to authenticated
  using ((student_id = auth.uid() and public.me_active()) or public.is_teacher());

-- the old questions stay readable (students: their own; the team: the admin only); nothing new is added there
drop policy if exists q_read on public.questions;
drop policy if exists q_ins on public.questions;
drop policy if exists q_staff on public.questions;
drop policy if exists a_read on public.answers;
drop policy if exists a_staff on public.answers;
create policy q_read on public.questions for select to authenticated using ((student_id = auth.uid() and public.me_active()) or public.is_admin());
create policy a_read on public.answers for select to authenticated using (
  public.is_admin() or exists(select 1 from public.questions q where q.id = question_id and q.student_id = auth.uid() and public.me_active()));

-- ============ 6) storage ============
-- chat photos and voice notes: private bucket, small files only, each file inside its chat's folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chats', 'chats', false, 5242880,
  array['image/jpeg','image/png','image/webp','audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/aac','audio/x-m4a'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists chat_files_ins on storage.objects;
create policy chat_files_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'chats' and public.can_post_chat(((storage.foldername(name))[1])::uuid));

drop policy if exists content_staff_ins on storage.objects;
drop policy if exists content_staff_upd on storage.objects;
drop policy if exists content_staff_del on storage.objects;
drop policy if exists q_img_ins on storage.objects;
drop policy if exists ans_ins on storage.objects;
create policy content_staff_ins on storage.objects for insert to authenticated with check (bucket_id = 'content' and public.is_teacher());
create policy content_staff_upd on storage.objects for update to authenticated using (bucket_id = 'content' and public.is_teacher());
create policy content_staff_del on storage.objects for delete to authenticated using (bucket_id = 'content' and public.is_teacher());

-- ============ 7) rights for Supabase's API roles ============
grant all on public.staff_subjects, public.chats, public.chat_messages to authenticated, service_role;
revoke all on public.staff_subjects, public.chats, public.chat_messages from anon;
revoke execute on function public.staff_has_subject(uuid, uuid) from public, anon;
revoke execute on function public.staff_can_chat(uuid, uuid) from public, anon;
revoke execute on function public.student_can_chat(uuid, uuid) from public, anon;
revoke execute on function public.can_read_chat(uuid) from public, anon;
revoke execute on function public.can_post_chat(uuid) from public, anon;
revoke execute on function public.end_chat(uuid) from public, anon;
revoke execute on function public.has_subject_access(uuid, uuid) from public, anon;
revoke execute on function public.can_view_lesson(uuid, uuid) from public, anon;
grant execute on function public.staff_has_subject(uuid, uuid) to authenticated, service_role;
grant execute on function public.staff_can_chat(uuid, uuid) to authenticated, service_role;
grant execute on function public.student_can_chat(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_read_chat(uuid) to authenticated, service_role;
grant execute on function public.can_post_chat(uuid) to authenticated, service_role;
grant execute on function public.end_chat(uuid) to authenticated, service_role;
grant execute on function public.me_active() to authenticated, service_role;
grant execute on function public.is_teacher() to authenticated, service_role;


-- ================================================================
-- Student profile and English names (same as update_2026-12-13c_profile_english.sql)
-- ================================================================

-- ============ 1) profile details ============
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles add column if not exists guardian_name text;
alter table public.profiles add column if not exists guardian_phone text;
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists school_name text;
alter table public.profiles add column if not exists grade text;
alter table public.profiles drop constraint if exists profiles_guardian_phone_check;
alter table public.profiles add constraint profiles_guardian_phone_check
  check (guardian_phone is null or guardian_phone ~ '^01[0125][0-9]{8}$');
alter table public.profiles drop constraint if exists profiles_details_len;
alter table public.profiles add constraint profiles_details_len check (
  coalesce(char_length(guardian_name),0) <= 80 and coalesce(char_length(city),0) <= 60
  and coalesce(char_length(school_name),0) <= 120 and coalesce(char_length(grade),0) <= 40);

-- new accounts: keep the chosen track / university and the guardian details from the sign-up form
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uni uuid;
  gp text := nullif(btrim(m->>'guardian_phone'), '');
begin
  begin uni := nullif(m->>'university_id','')::uuid; exception when others then uni := null; end;
  if uni is not null and not exists (select 1 from public.universities where id = uni) then uni := null; end if;
  if gp is not null and gp !~ '^01[0125][0-9]{8}$' then gp := null; end if;
  insert into public.profiles (id, full_name, phone, email, role, university_id, guardian_name, guardian_phone)
  values (new.id,
          left(coalesce(m->>'full_name',''), 80),
          nullif(m->>'phone',''),
          lower(new.email),
          'student',
          uni,
          nullif(left(btrim(coalesce(m->>'guardian_name','')), 80), ''),
          gp);
  return new;
end $$;

-- only the admin changes roles, bans, email and staff track.
-- a student may add a phone once (if it is empty) and may only point the photo at a file in their own folder
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone and old.phone is not null then raise exception 'not allowed'; end if;
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
    if new.staff_track is distinct from old.staff_track then raise exception 'not allowed'; end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and (new.avatar_path not like (new.id::text || '/%') or new.avatar_path like '%..%') then
      raise exception 'not allowed';
    end if;
  end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

-- ============ 2) profile photos: private bucket, each user writes only in their own folder ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatar_ins on storage.objects;
drop policy if exists avatar_del on storage.objects;
create policy avatar_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text and public.me_active());
create policy avatar_del on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============ 3) English names for the starter rows (only rows still carrying the original Arabic name) ============
update public.universities set name = 'Thanaweya Amma' where kind = 'school' and name = 'ثانوية عامة';
update public.universities set name = 'Misr University for Science and Technology' where name = 'جامعة مصر للعلوم والتكنولوجيا';
update public.universities set name = 'Cairo University' where name = 'جامعة القاهرة';
update public.universities set name = 'Ain Shams University' where name = 'جامعة عين شمس';
update public.universities set name = 'Helwan University' where name = 'جامعة حلوان';

-- ============ 4) rights ============
grant all on public.profiles to authenticated, service_role;
grant execute on function public.protect_profile() to authenticated, service_role;

-- ================================================================
-- Exams, team contacts, Thanaweya Amma courses, teachers see only their students
-- (same as update_2026-12-13d_exams_team.sql)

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

-- ================================================================
-- Round 6: admin team, sales, permissions, activity, views, codes, devices, fees, discounts, support
-- (same as update_2026-12-13e_round6.sql)

-- ============ 1) two new jobs: manager (admin team) and sales ============
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('student','teacher','assistant','admin','manager','sales'));

-- admin team: sees everything, changes nothing directly (every change waits for the admin)
create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'manager' and not blocked from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_sales() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'sales' and not blocked from public.profiles where id = auth.uid()), false)
$$;

-- sales staff see only their own area: course lists, lessons and the rest stay hidden from them
create or replace function public.me_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select not blocked and role <> 'sales' from public.profiles where id = auth.uid()), false)
$$;

-- ============ 2) student code and device limit on each account ============
alter table public.profiles add column if not exists student_code text;
alter table public.profiles add column if not exists max_devices int not null default 2;
alter table public.profiles add column if not exists removed_at timestamptz;          -- "Removed" list: hidden and signed out, data kept, the admin can restore
alter table public.profiles add column if not exists removed_was_blocked boolean not null default false;
alter table public.profiles drop constraint if exists profiles_max_devices_check;
alter table public.profiles add constraint profiles_max_devices_check check (max_devices between 1 and 10);
create unique index if not exists profiles_student_code on public.profiles (student_code);

-- BA + 6 characters, no look-alike letters (0/O, 1/I/L)
create or replace function public.gen_student_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare a text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; c text; i int;
begin
  loop
    c := 'BA';
    for i in 1..6 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from public.profiles where student_code = c);
  end loop;
  return c;
end $$;

create or replace function public.profile_code_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.student_code := public.gen_student_code();
  new.max_devices := 2;
  return new;
end $$;
drop trigger if exists profile_code_before_insert on public.profiles;
create trigger profile_code_before_insert before insert on public.profiles
  for each row execute function public.profile_code_before_insert();

do $$
declare r record;
begin
  for r in select id from public.profiles where student_code is null loop
    update public.profiles set student_code = public.gen_student_code() where id = r.id;
  end loop;
end $$;

-- only the admin changes roles, bans, email, staff track, the student code and the device limit
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone and old.phone is not null then raise exception 'not allowed'; end if;
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
    if new.staff_track is distinct from old.staff_track then raise exception 'not allowed'; end if;
    if new.student_code is distinct from old.student_code then raise exception 'not allowed'; end if;
    if new.max_devices is distinct from old.max_devices then raise exception 'not allowed'; end if;
    if new.removed_at is distinct from old.removed_at or new.removed_was_blocked is distinct from old.removed_was_blocked then raise exception 'not allowed'; end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and (new.avatar_path not like (new.id::text || '/%') or new.avatar_path like '%..%') then
      raise exception 'not allowed';
    end if;
  end if;
  if new.student_code is null then new.student_code := coalesce(old.student_code, public.gen_student_code()); end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

-- ============ 3) requests from the admin team, waiting for the admin ============
create table if not exists public.change_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid references public.profiles(id) on delete set null default auth.uid(),
  kind text not null check (kind ~ '^[A-Za-z]{3,40}$'),
  payload jsonb not null default '{}'::jsonb check (pg_column_size(payload) < 20000),
  summary text not null check (char_length(summary) between 1 and 600),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists change_requests_status on public.change_requests (status, created_at desc);

-- ============ 4) what each science-team member may do (the admin switches each one on) ============
-- teachers keep full rights on their own courses; these switches are for assistants
create table if not exists public.staff_permissions (
  staff_id uuid primary key references public.profiles(id) on delete cascade,
  can_upload_pdf boolean not null default false,
  can_grade boolean not null default false,
  can_upload_video boolean not null default false,
  updated_at timestamptz not null default now()
);

-- may the signed-in team member do this job ('pdf' | 'grade' | 'video') in this course?
create or replace function public.staff_can(p_perm text, p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.blocked then false
      when p.role = 'admin' then true
      when p.role = 'teacher' then public.staff_has_subject(p.id, p_subject)
      when p.role = 'assistant' then
        exists (select 1 from public.staff_subjects ss where ss.staff_id = p.id and ss.subject_id = p_subject)
        and exists (select 1 from public.staff_permissions sp where sp.staff_id = p.id and case p_perm
              when 'pdf' then sp.can_upload_pdf when 'grade' then sp.can_grade when 'video' then sp.can_upload_video else false end)
      else false end
    from public.profiles p where p.id = auth.uid()), false)
$$;

-- an assistant with the switch on adds a lesson PDF (Google Drive link) or the homework solution video (YouTube link)
create or replace function public.set_lesson_link(p_lesson uuid, p_field text, p_url text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid; u text := nullif(btrim(coalesce(p_url, '')), '');
begin
  select subject_id into sid from public.lessons where id = p_lesson;
  if sid is null then raise exception 'not found'; end if;
  if p_field not in ('pdf','video') then raise exception 'not allowed'; end if;
  if not public.staff_can(p_field, sid) then raise exception 'not allowed'; end if;
  if u is not null and (u !~ '^https://' or char_length(u) > 500) then raise exception 'bad link'; end if;
  insert into public.lesson_videos (lesson_id) values (p_lesson) on conflict (lesson_id) do nothing;
  if p_field = 'pdf' then update public.lesson_videos set pdf_url = u where lesson_id = p_lesson;
  else update public.lesson_videos set solution_url = u where lesson_id = p_lesson; end if;
end $$;

-- ============ 5) time active per team member per day (Cairo time) ============
create table if not exists public.staff_activity (
  staff_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  minutes int not null default 0,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (staff_id, day)
);

-- called about once a minute while a team page is open and visible
create or replace function public.touch_activity() returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Africa/Cairo')::date;
begin
  if not (public.is_staff() or public.is_manager() or public.is_sales()) then return; end if;
  insert into public.staff_activity (staff_id, day, minutes) values (auth.uid(), d, 1)
  on conflict (staff_id, day) do update set
    minutes = public.staff_activity.minutes + case when now() - public.staff_activity.last_seen >= interval '50 seconds' then 1 else 0 end,
    last_seen = case when now() - public.staff_activity.last_seen >= interval '50 seconds' then now() else public.staff_activity.last_seen end;
end $$;

-- ============ 6) who opened and played each lesson, and how many times ============
create table if not exists public.lesson_views (
  student_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  opens int not null default 0,
  plays int not null default 0,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (student_id, lesson_id)
);
create index if not exists lesson_views_lesson on public.lesson_views (lesson_id);

create or replace function public.log_lesson_view(p_lesson uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  if p_kind not in ('open','play') then return; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then return; end if;
  if not public.can_view_lesson(auth.uid(), p_lesson) then return; end if;
  select * into v from public.lesson_views where student_id = auth.uid() and lesson_id = p_lesson for update;
  if v is null then
    insert into public.lesson_views (student_id, lesson_id, opens, plays)
    values (auth.uid(), p_lesson, case when p_kind = 'open' then 1 else 0 end, case when p_kind = 'play' then 1 else 0 end)
    on conflict do nothing;
  elsif p_kind = 'open' then
    -- a reload within 30 seconds is not a new view
    update public.lesson_views set opens = opens + case when now() - last_at >= interval '30 seconds' then 1 else 0 end, last_at = now()
    where student_id = auth.uid() and lesson_id = p_lesson;
  else
    update public.lesson_views set plays = plays + 1, last_at = now() where student_id = auth.uid() and lesson_id = p_lesson;
  end if;
end $$;

-- ============ 7) devices: a limit per student, a list, and alerts for the admin ============
create table if not exists public.student_devices (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null check (device_id ~ '^[A-Za-z0-9-]{16,64}$'),
  label text check (label is null or char_length(label) <= 80),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  revoked boolean not null default false,
  unique (student_id, device_id)
);

create table if not exists public.admin_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('new_device','device_limit')),
  student_id uuid references public.profiles(id) on delete cascade,
  device_id text,
  message text not null check (char_length(message) <= 300),
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists admin_alerts_new on public.admin_alerts (seen, created_at desc);

-- called on each student page: 'ok', 'limit' (too many devices) or 'removed' (the admin removed this device)
create or replace function public.register_device(p_device text, p_label text) returns text
language plpgsql security definer set search_path = public as $$
declare me record; d record; n int; lbl text := nullif(left(btrim(coalesce(p_label, '')), 80), '');
begin
  select id, role, blocked, max_devices, full_name into me from public.profiles where id = auth.uid() for update;
  if me is null or me.role <> 'student' or me.blocked then return 'ok'; end if;
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{16,64}$' then return 'limit'; end if;
  select * into d from public.student_devices where student_id = me.id and device_id = p_device;
  if d is not null then
    if d.revoked then return 'removed'; end if;
    if now() - d.last_seen > interval '5 minutes' then
      update public.student_devices set last_seen = now(), label = coalesce(lbl, label) where id = d.id;
    end if;
    return 'ok';
  end if;
  select count(*) into n from public.student_devices where student_id = me.id and not revoked;
  if n >= me.max_devices then
    if not exists (select 1 from public.admin_alerts where student_id = me.id and kind = 'device_limit'
                   and device_id = p_device and created_at > now() - interval '1 day') then
      insert into public.admin_alerts (kind, student_id, device_id, message)
      values ('device_limit', me.id, p_device, left(coalesce(me.full_name, '') || ' tried to sign in on another device (' || coalesce(lbl, 'unknown device') || ') but already uses ' || n || '.', 300));
    end if;
    return 'limit';
  end if;
  insert into public.student_devices (student_id, device_id, label) values (me.id, p_device, lbl);
  if n >= 1 then
    insert into public.admin_alerts (kind, student_id, device_id, message)
    values ('new_device', me.id, p_device, left(coalesce(me.full_name, '') || ' signed in on a new device (' || coalesce(lbl, 'unknown device') || '). Devices now: ' || (n + 1) || ' of ' || me.max_devices || '.', 300));
  end if;
  return 'ok';
end $$;

-- ============ 8) fees per student per course (recorded by the admin; display only, the site takes no money) ============
create table if not exists public.student_course_payments (
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  total numeric(10,2) not null default 0 check (total >= 0),
  paid numeric(10,2) not null default 0 check (paid >= 0),
  status text generated always as (
    case when paid > 0 and paid >= total then 'paid' when paid > 0 then 'partial' else 'unpaid' end) stored,
  note text check (note is null or char_length(note) <= 200),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (student_id, subject_id)
);

-- ============ 9) course discount (shown as the old price crossed out) ============
alter table public.subjects add column if not exists discount_on boolean not null default false;
alter table public.subjects add column if not exists discount_price numeric(10,2);
alter table public.subjects drop constraint if exists subjects_discount_price_check;
alter table public.subjects add constraint subjects_discount_price_check check (discount_price is null or discount_price >= 0);

-- ============ 10) support numbers shown to students ============
create table if not exists public.support_contacts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('whatsapp','phone')),
  label text check (label is null or char_length(label) <= 60),
  number text not null check (number ~ '^\+?[0-9 ]{6,20}$'),
  position int not null default 0,
  created_at timestamptz not null default now()
);

-- ============ 11) sales team: groups, contact numbers, marketing ideas ============
create table if not exists public.sales_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  platform text check (platform is null or char_length(platform) <= 40),
  link text check (link is null or (link ~ '^https://' and char_length(link) <= 300)),
  members int check (members is null or members between 0 and 10000000),
  note text check (note is null or char_length(note) <= 300),
  added_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.sales_contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  phone text not null check (phone ~ '^\+?[0-9 ]{6,20}$'),
  note text check (note is null or char_length(note) <= 300),
  added_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.sales_ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  details text check (details is null or char_length(details) <= 3000),
  status text not null default 'new' check (status in ('new','approved','rejected','done')),
  admin_comment text check (admin_comment is null or char_length(admin_comment) <= 1000),
  added_by uuid references public.profiles(id) on delete set null default auth.uid(),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

-- ============ 12) rules (row level security) ============
alter table public.change_requests enable row level security;
alter table public.staff_permissions enable row level security;
alter table public.staff_activity enable row level security;
alter table public.lesson_views enable row level security;
alter table public.student_devices enable row level security;
alter table public.admin_alerts enable row level security;
alter table public.student_course_payments enable row level security;
alter table public.support_contacts enable row level security;
alter table public.sales_groups enable row level security;
alter table public.sales_contacts enable row level security;
alter table public.sales_ideas enable row level security;

drop policy if exists cr_read on public.change_requests;
drop policy if exists cr_ins on public.change_requests;
drop policy if exists cr_admin on public.change_requests;
drop policy if exists cr_del on public.change_requests;
create policy cr_read on public.change_requests for select to authenticated using (public.is_admin() or public.is_manager());
create policy cr_ins on public.change_requests for insert to authenticated
  with check (public.is_manager() and requested_by = auth.uid() and status = 'pending' and decided_by is null and decided_at is null);
create policy cr_admin on public.change_requests for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy cr_del on public.change_requests for delete to authenticated
  using (public.is_admin() or (public.is_manager() and requested_by = auth.uid() and status = 'pending'));

drop policy if exists sp_read on public.staff_permissions;
drop policy if exists sp_admin on public.staff_permissions;
create policy sp_read on public.staff_permissions for select to authenticated using (staff_id = auth.uid() or public.is_admin());
create policy sp_admin on public.staff_permissions for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists sa_read on public.staff_activity;
create policy sa_read on public.staff_activity for select to authenticated using (staff_id = auth.uid() or public.is_admin());

drop policy if exists lvw_read on public.lesson_views;
create policy lvw_read on public.lesson_views for select to authenticated using (
  (student_id = auth.uid() and public.me_active())
  or exists (select 1 from public.lessons l where l.id = lesson_views.lesson_id and public.owns_subject(l.subject_id)));

drop policy if exists dev_read on public.student_devices;
drop policy if exists dev_admin on public.student_devices;
create policy dev_read on public.student_devices for select to authenticated using ((student_id = auth.uid() and public.me_active()) or public.is_admin());
create policy dev_admin on public.student_devices for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists al_admin on public.admin_alerts;
create policy al_admin on public.admin_alerts for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists scp_read on public.student_course_payments;
drop policy if exists scp_admin on public.student_course_payments;
create policy scp_read on public.student_course_payments for select to authenticated using ((student_id = auth.uid() and public.me_active()) or public.is_admin());
create policy scp_admin on public.student_course_payments for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists sup_read on public.support_contacts;
drop policy if exists sup_admin on public.support_contacts;
create policy sup_read on public.support_contacts for select to anon, authenticated using (true);
create policy sup_admin on public.support_contacts for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists sg_read on public.sales_groups;
drop policy if exists sg_ins on public.sales_groups;
drop policy if exists sg_upd on public.sales_groups;
drop policy if exists sg_del on public.sales_groups;
create policy sg_read on public.sales_groups for select to authenticated using (public.is_sales() or public.is_admin());
create policy sg_ins on public.sales_groups for insert to authenticated with check ((public.is_sales() or public.is_admin()) and added_by = auth.uid());
create policy sg_upd on public.sales_groups for update to authenticated
  using ((public.is_sales() and added_by = auth.uid()) or public.is_admin()) with check ((public.is_sales() and added_by = auth.uid()) or public.is_admin());
create policy sg_del on public.sales_groups for delete to authenticated using ((public.is_sales() and added_by = auth.uid()) or public.is_admin());

drop policy if exists sc_read on public.sales_contacts;
drop policy if exists sc_ins on public.sales_contacts;
drop policy if exists sc_upd on public.sales_contacts;
drop policy if exists sc_del on public.sales_contacts;
create policy sc_read on public.sales_contacts for select to authenticated using (public.is_sales() or public.is_admin());
create policy sc_ins on public.sales_contacts for insert to authenticated with check ((public.is_sales() or public.is_admin()) and added_by = auth.uid());
create policy sc_upd on public.sales_contacts for update to authenticated
  using ((public.is_sales() and added_by = auth.uid()) or public.is_admin()) with check ((public.is_sales() and added_by = auth.uid()) or public.is_admin());
create policy sc_del on public.sales_contacts for delete to authenticated using ((public.is_sales() and added_by = auth.uid()) or public.is_admin());

-- ideas: sales add them; only the admin approves, rejects and comments
drop policy if exists si_read on public.sales_ideas;
drop policy if exists si_ins on public.sales_ideas;
drop policy if exists si_upd on public.sales_ideas;
drop policy if exists si_del on public.sales_ideas;
create policy si_read on public.sales_ideas for select to authenticated using (public.is_sales() or public.is_admin());
create policy si_ins on public.sales_ideas for insert to authenticated
  with check ((public.is_sales() or public.is_admin()) and added_by = auth.uid() and status = 'new' and admin_comment is null and decided_at is null);
create policy si_upd on public.sales_ideas for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy si_del on public.sales_ideas for delete to authenticated
  using ((public.is_sales() and added_by = auth.uid() and status = 'new') or public.is_admin());

-- exams: an assistant with "grade" switched on reads and marks the essays of their courses
create or replace function public.grades_exam(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.owns_subject(e.subject_id) or public.staff_can('grade', e.subject_id)
    from public.exams e where e.id = p_exam), false)
$$;

drop policy if exists ex_read on public.exams;
create policy ex_read on public.exams for select to authenticated using (public.owns_subject(subject_id) or public.exam_visible(id) or public.staff_can('grade', subject_id));
drop policy if exists exq_read on public.exam_questions;
create policy exq_read on public.exam_questions for select to authenticated using (
  public.grades_exam(exam_id)
  or (public.exam_visible(exam_id) and exists (select 1 from public.exam_attempts a where a.exam_id = exam_questions.exam_id and a.student_id = auth.uid())));
drop policy if exists exk_read on public.exam_keys;
create policy exk_read on public.exam_keys for select to authenticated using (
  exists (select 1 from public.exam_questions q join public.exams e on e.id = q.exam_id
          where q.id = exam_keys.question_id
            and (public.grades_exam(e.id)
                 or (e.show_answers and (e.closes_at is null or e.closes_at <= now()) and public.me_active()
                     and exists (select 1 from public.exam_attempts a where a.exam_id = e.id and a.student_id = auth.uid() and a.status <> 'in_progress')))));
drop policy if exists exa_read on public.exam_attempts;
create policy exa_read on public.exam_attempts for select to authenticated using (student_id = auth.uid() or public.grades_exam(exam_id));
drop policy if exists exr_read on public.exam_responses;
create policy exr_read on public.exam_responses for select to authenticated using (
  exists (select 1 from public.exam_attempts a where a.id = exam_responses.attempt_id and (a.student_id = auth.uid() or public.grades_exam(a.exam_id))));

create or replace function public.grade_attempt(p_attempt uuid, p_grades jsonb, p_feedback text) returns void
language plpgsql security definer set search_path = public as $$
declare a record; r record; v jsonb; pts numeric; man numeric := 0;
begin
  select * into a from public.exam_attempts where id = p_attempt for update;
  if a is null or not public.grades_exam(a.exam_id) then raise exception 'not allowed'; end if;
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

-- an assistant who marks a course's exams sees those students' names
create or replace function public.staff_sees_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and (
       exists (select 1 from public.access_overrides o where o.student_id = p_student and public.staff_has_subject(auth.uid(), o.subject_id))
    or exists (select 1 from public.subscriptions s where s.student_id = p_student and public.staff_has_subject(auth.uid(), s.subject_id))
    or exists (select 1 from public.payments y where y.student_id = p_student and public.staff_has_subject(auth.uid(), y.subject_id))
    or exists (select 1 from public.chats c where c.student_id = p_student and public.staff_can_chat(auth.uid(), c.subject_id))
    or exists (select 1 from public.exam_attempts t join public.exams e on e.id = t.exam_id
               where t.student_id = p_student and (public.staff_has_subject(auth.uid(), e.subject_id) or public.staff_can('grade', e.subject_id))))
$$;

-- the admin team reads everything (no write rights anywhere: their changes go through change_requests)
do $$
declare t text;
begin
  foreach t in array array['profiles','universities','subjects','lessons','reviews','materials','payments','pay_settings',
    'subscriptions','access_overrides','questions','answers','staff_subjects','chats','chat_messages','team_contacts',
    'exams','exam_questions','exam_keys','exam_attempts','exam_responses','staff_permissions','staff_activity',
    'lesson_views','student_devices','admin_alerts','student_course_payments','sales_groups','sales_contacts','sales_ideas'] loop
    execute format('drop policy if exists mgr_read on public.%I', t);
    execute format('create policy mgr_read on public.%I for select to authenticated using (public.is_manager())', t);
  end loop;
end $$;

-- ============ 13) team numbers for the admin: replies, chats, sessions ended, minutes active ============
create or replace function public.staff_stats(p_from timestamptz, p_to timestamptz)
returns table (staff_id uuid, replies bigint, chats_answered bigint, chats_ended bigint, minutes bigint)
language sql stable security definer set search_path = public as $$
  select p.id,
    (select count(*) from public.chat_messages m where m.sender_id = p.id and m.from_staff and m.created_at >= p_from and m.created_at < p_to),
    (select count(distinct m.chat_id) from public.chat_messages m where m.sender_id = p.id and m.from_staff and m.created_at >= p_from and m.created_at < p_to),
    (select count(*) from public.chats c where c.ended_by = p.id and c.ended_at >= p_from and c.ended_at < p_to),
    (select coalesce(sum(a.minutes), 0) from public.staff_activity a where a.staff_id = p.id
       and a.day >= (p_from at time zone 'Africa/Cairo')::date and a.day <= (p_to at time zone 'Africa/Cairo')::date)
  from public.profiles p
  where p.role in ('teacher','assistant','admin','manager','sales') and (public.is_admin() or public.is_manager())
$$;

-- ============ 15) removing and restoring accounts (admin only) ============
-- "Remove": the account is hidden, cannot sign in (the site also bans the login) and loses every right,
-- but all its data stays. "Restore" puts it back exactly as it was, ban state included.
create or replace function public.admin_remove_account(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into p from public.profiles where id = p_id for update;
  if p is null then raise exception 'not found'; end if;
  if p.id = auth.uid() or p.role = 'admin' then raise exception 'not allowed'; end if;
  if p.removed_at is not null then return; end if;
  update public.profiles set removed_was_blocked = p.blocked, blocked = true, removed_at = now() where id = p_id;
  update public.chats set status = 'ended', ended_by = auth.uid(), ended_at = now(), waiting_since = null
    where student_id = p_id and status = 'open';
end $$;

create or replace function public.admin_restore_account(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into p from public.profiles where id = p_id for update;
  if p is null then raise exception 'not found'; end if;
  if p.removed_at is null then return; end if;
  update public.profiles set blocked = p.removed_was_blocked, removed_at = null, removed_was_blocked = false where id = p_id;
end $$;

-- "Delete permanently" is done by the site with the service key (login + files). These keep it from being stopped:
-- old one-shot answers keep their text when the team member who wrote them is deleted
alter table public.answers alter column staff_id drop not null;
alter table public.answers drop constraint if exists answers_staff_id_fkey;
alter table public.answers add constraint answers_staff_id_fkey foreign key (staff_id) references public.profiles(id) on delete set null;

-- ============ 16) assistant pay per finished chat session, reply times, bonuses and deductions ============
create table if not exists public.assistant_pay_rules (
  id boolean primary key default true check (id),
  session_price numeric(10,2) not null default 10 check (session_price between 0 and 100000),
  late_minutes int not null default 2 check (late_minutes between 1 and 60),
  late_deduction numeric(10,2) not null default 0 check (late_deduction between 0 and 100000),
  noreply_deduction numeric(10,2) not null default 0 check (noreply_deduction between 0 and 100000),
  updated_at timestamptz not null default now()
);
insert into public.assistant_pay_rules (id) values (true) on conflict do nothing;
-- a price for one assistant only (empty = the general price)
alter table public.staff_permissions add column if not exists session_price numeric(10,2) check (session_price is null or session_price between 0 and 100000);

-- every student question in a chat: when it was asked, when and by whom it was answered, and whether that was late
create table if not exists public.chat_waits (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  asked_at timestamptz not null,
  answered_at timestamptz,
  answered_by uuid references public.profiles(id) on delete set null,
  response_sec int,
  late boolean not null default false,
  unanswered boolean not null default false,       -- the session was closed while this question had no reply
  closed_by uuid references public.profiles(id) on delete set null
);
create index if not exists chat_waits_chat on public.chat_waits (chat_id, asked_at);
create index if not exists chat_waits_by on public.chat_waits (answered_by, answered_at);
create index if not exists chat_waits_closed on public.chat_waits (closed_by) where unanswered;

create or replace function public.chat_wait_track() returns trigger
language plpgsql security definer set search_path = public as $$
declare w record; lim int;
begin
  select * into w from public.chat_waits where chat_id = new.chat_id and answered_at is null and not unanswered
    order by asked_at limit 1;
  if new.from_staff then
    if w.id is not null then
      select late_minutes into lim from public.assistant_pay_rules where id;
      update public.chat_waits set answered_at = new.created_at, answered_by = new.sender_id,
        response_sec = greatest(0, extract(epoch from new.created_at - w.asked_at))::int,
        late = new.created_at - w.asked_at > make_interval(mins => coalesce(lim, 2))
        where id = w.id;
    end if;
  elsif w.id is null then
    insert into public.chat_waits (chat_id, asked_at) values (new.chat_id, new.created_at);
  end if;
  return null;
end $$;
drop trigger if exists chat_wait_track on public.chat_messages;
create trigger chat_wait_track after insert on public.chat_messages
  for each row execute function public.chat_wait_track();

-- closing a session while a question is still waiting counts as "no reply" for whoever closed it
create or replace function public.chat_wait_close() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ended' and old.status <> 'ended' then
    update public.chat_waits set unanswered = true, closed_by = new.ended_by
      where chat_id = new.id and answered_at is null and not unanswered;
  end if;
  return null;
end $$;
drop trigger if exists chat_wait_close on public.chats;
create trigger chat_wait_close after update on public.chats
  for each row execute function public.chat_wait_close();

-- the assistant's money, one line per event: each finished session at the price that applied that day,
-- deductions for late replies / no reply, bonuses and deductions by hand, and payouts ("Pay out" = balance back to zero)
create table if not exists public.pay_ledger (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('session','late','noreply','bonus','deduction','payout')),
  amount numeric(10,2) not null check (amount >= 0 and amount <= 1000000),
  chat_id uuid references public.chats(id) on delete set null,
  wait_id uuid references public.chat_waits(id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists pay_ledger_staff on public.pay_ledger (staff_id, created_at desc);
create unique index if not exists pay_ledger_one_session on public.pay_ledger (chat_id, staff_id) where kind = 'session';
create unique index if not exists pay_ledger_one_wait on public.pay_ledger (wait_id, kind) where wait_id is not null;

create or replace function public.staff_session_price(p_staff uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sp.session_price from public.staff_permissions sp where sp.staff_id = p_staff),
                  (select r.session_price from public.assistant_pay_rules r where r.id), 0)
$$;

-- money lines written by the database itself (never by a form)
create or replace function public.chat_wait_money() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.assistant_pay_rules where id;
  if new.late and not coalesce(old.late, false) and new.answered_by is not null and r.late_deduction > 0
     and (select role from public.profiles where id = new.answered_by) = 'assistant' then
    insert into public.pay_ledger (staff_id, kind, amount, chat_id, wait_id, note, created_by)
      values (new.answered_by, 'late', r.late_deduction, new.chat_id, new.id, 'Late reply (' || coalesce(new.response_sec / 60, 0) || ' min)', null)
      on conflict do nothing;
  end if;
  if new.unanswered and not coalesce(old.unanswered, false) and new.closed_by is not null and r.noreply_deduction > 0
     and (select role from public.profiles where id = new.closed_by) = 'assistant' then
    insert into public.pay_ledger (staff_id, kind, amount, chat_id, wait_id, note, created_by)
      values (new.closed_by, 'noreply', r.noreply_deduction, new.chat_id, new.id, 'Session closed without a reply', null)
      on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists chat_wait_money on public.chat_waits;
create trigger chat_wait_money after update on public.chat_waits
  for each row execute function public.chat_wait_money();

-- a finished session: an assistant closes a chat in which they replied; paid at their price on that day
create or replace function public.chat_session_money() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ended' and old.status <> 'ended' and new.ended_by is not null
     and (select role from public.profiles where id = new.ended_by) = 'assistant'
     and exists (select 1 from public.chat_messages x where x.chat_id = new.id and x.sender_id = new.ended_by and x.from_staff) then
    insert into public.pay_ledger (staff_id, kind, amount, chat_id, note, created_by)
      values (new.ended_by, 'session', public.staff_session_price(new.ended_by), new.id, left(new.title, 80), null)
      on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists chat_session_money on public.chats;
create trigger chat_session_money after update on public.chats
  for each row execute function public.chat_session_money();

create or replace function public.staff_balance(p_staff uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when kind in ('session','bonus') then amount else -amount end), 0)
  from public.pay_ledger where staff_id = p_staff
$$;

-- "Pay out": records what was handed over and brings the balance back to zero (admin only)
create or replace function public.pay_out(p_staff uuid, p_note text default null) returns numeric
language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('payout:' || p_staff::text));
  bal := public.staff_balance(p_staff);
  if bal <= 0 then return 0; end if;
  insert into public.pay_ledger (staff_id, kind, amount, note) values (p_staff, 'payout', bal, nullif(left(btrim(coalesce(p_note, '')), 300), ''));
  return bal;
end $$;

alter table public.assistant_pay_rules enable row level security;
alter table public.chat_waits enable row level security;
alter table public.pay_ledger enable row level security;
drop policy if exists apr_read on public.assistant_pay_rules;
create policy apr_read on public.assistant_pay_rules for select to authenticated using (public.is_staff() or public.is_manager());
drop policy if exists apr_write on public.assistant_pay_rules;
create policy apr_write on public.assistant_pay_rules for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists cw_read on public.chat_waits;
create policy cw_read on public.chat_waits for select to authenticated using (
  public.is_admin() or public.is_manager() or answered_by = auth.uid() or closed_by = auth.uid());
drop policy if exists pl_read on public.pay_ledger;
create policy pl_read on public.pay_ledger for select to authenticated using (
  public.is_admin() or public.is_manager() or staff_id = auth.uid());
-- by hand: bonuses and deductions only; payouts go through pay_out()
drop policy if exists pl_write on public.pay_ledger;
create policy pl_write on public.pay_ledger for insert to authenticated with check (public.is_admin() and kind in ('bonus','deduction'));
drop policy if exists pl_del on public.pay_ledger;
create policy pl_del on public.pay_ledger for delete to authenticated using (public.is_admin() and kind in ('bonus','deduction'));
-- an assistant may read their own switches and price
drop policy if exists sp_self on public.staff_permissions;
create policy sp_self on public.staff_permissions for select to authenticated using (staff_id = auth.uid());

-- the calculator: one team member, one period, plus the running totals.
-- The admin and the admin team see anyone; everyone else only themselves.
drop function if exists public.assistant_earnings(uuid, timestamptz, timestamptz);
create or replace function public.assistant_earnings(p_staff uuid, p_from timestamptz, p_to timestamptz)
returns table (price numeric, sessions bigint, sessions_total numeric, late bigint, late_total numeric, noreply bigint, noreply_total numeric,
  bonuses numeric, deductions numeric, net numeric, minutes bigint, answered bigint, avg_response_sec int, late_replies bigint,
  balance numeric, total_earned numeric, total_paid numeric, payouts bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not (p_staff = auth.uid() or public.is_admin() or public.is_manager()) then return; end if;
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

-- the bell in the team's pages: chats this person may answer that wait for a reply, and how many are late
create or replace function public.staff_alerts()
returns table (waiting bigint, late bigint, oldest timestamptz, newest timestamptz)
language sql stable security definer set search_path = public as $$
  select count(*), count(*) filter (where c.waiting_since < now() - make_interval(mins => (select late_minutes from public.assistant_pay_rules where id))),
    min(c.waiting_since), max(c.waiting_since)
  from public.chats c
  where c.status = 'open' and c.waiting_since is not null and auth.uid() is not null
    and public.staff_can_chat(auth.uid(), c.subject_id)
$$;

grant all on public.assistant_pay_rules, public.chat_waits, public.pay_ledger to authenticated, service_role;
revoke all on public.assistant_pay_rules, public.chat_waits, public.pay_ledger from anon;
do $$
declare t text;
begin
  foreach t in array array['assistant_pay_rules','chat_waits','pay_ledger'] loop
    execute format('drop policy if exists mgr_read on public.%I', t);
    execute format('create policy mgr_read on public.%I for select to authenticated using (public.is_manager())', t);
  end loop;
end $$;
do $$
declare f text;
begin
  foreach f in array array['admin_remove_account(uuid)','admin_restore_account(uuid)','assistant_earnings(uuid, timestamptz, timestamptz)',
    'staff_alerts()','chat_wait_track()','chat_wait_close()','chat_wait_money()','chat_session_money()','staff_session_price(uuid)',
    'staff_balance(uuid)','pay_out(uuid, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ============ 14) rights ============
grant all on public.change_requests, public.staff_permissions, public.staff_activity, public.lesson_views,
  public.student_devices, public.admin_alerts, public.student_course_payments, public.support_contacts,
  public.sales_groups, public.sales_contacts, public.sales_ideas to authenticated, service_role;
revoke all on public.change_requests, public.staff_permissions, public.staff_activity, public.lesson_views,
  public.student_devices, public.admin_alerts, public.student_course_payments, public.support_contacts,
  public.sales_groups, public.sales_contacts, public.sales_ideas from anon;
grant select on public.support_contacts to anon;

do $$
declare f text;
begin
  foreach f in array array['me_active()','is_manager()','is_sales()','gen_student_code()','profile_code_before_insert()',
    'staff_can(text, uuid)','set_lesson_link(uuid, text, text)','touch_activity()','log_lesson_view(uuid, text)',
    'register_device(text, text)','grades_exam(uuid)','grade_attempt(uuid, jsonb, text)','staff_sees_student(uuid)',
    'staff_stats(timestamptz, timestamptz)','protect_profile()'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ============ 17) an assistant with a switch on sees the current PDF / solution link of their lessons ============
drop policy if exists lv_assist_read on public.lesson_videos;
create policy lv_assist_read on public.lesson_videos for select to authenticated using (
  public.staff_can('pdf', (select l.subject_id from public.lessons l where l.id = lesson_id))
  or public.staff_can('video', (select l.subject_id from public.lessons l where l.id = lesson_id)));
-- the admin team also sees which lessons have their video / PDF links (read only)
do $$
declare t text;
begin
  foreach t in array array['lesson_videos','review_videos','material_links'] loop
    execute format('drop policy if exists mgr_read on public.%I', t);
    execute format('create policy mgr_read on public.%I for select to authenticated using (public.is_manager())', t);
  end loop;
end $$;

-- ================================================================
-- Round 7: language choice, sign-up fields, visitor questions
-- (same as update_2026-12-13f_lang_signup.sql)

alter table public.profiles add column if not exists lang text not null default 'en';
alter table public.profiles drop constraint if exists profiles_lang_check;
alter table public.profiles add constraint profiles_lang_check check (lang in ('en','ar'));

-- a new account keeps what the sign-up form sent (city, school or faculty, grade, language)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uni uuid;
  gp text := nullif(btrim(m->>'guardian_phone'), '');
begin
  begin uni := nullif(m->>'university_id','')::uuid; exception when others then uni := null; end;
  if uni is not null and not exists (select 1 from public.universities where id = uni) then uni := null; end if;
  if gp is not null and gp !~ '^01[0125][0-9]{8}$' then gp := null; end if;
  insert into public.profiles (id, full_name, phone, email, role, university_id, guardian_name, guardian_phone, city, school_name, grade, lang)
  values (new.id,
          left(coalesce(m->>'full_name',''), 80),
          nullif(m->>'phone',''),
          lower(new.email),
          'student',
          uni,
          nullif(left(btrim(coalesce(m->>'guardian_name','')), 80), ''),
          gp,
          nullif(left(btrim(coalesce(m->>'city','')), 60), ''),
          nullif(left(btrim(coalesce(m->>'school_name','')), 120), ''),
          nullif(left(btrim(coalesce(m->>'grade','')), 40), ''),
          case when m->>'lang' = 'ar' then 'ar' else 'en' end);
  return new;
end $$;

-- ---------------------------------------------------------------
-- Questions from visitors (students or parents with no account yet)
-- The site saves them through submit_inquiry (server only, with limits).
-- The admin and the sales team read and answer them; the admin team (manager) reads.
create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  asker text not null default 'student' check (asker in ('student','parent')),
  phone text not null check (phone ~ '^01[0125][0-9]{8}$'),
  email text check (email is null or char_length(email) <= 120),
  question text not null check (char_length(question) between 5 and 1500),
  lang text not null default 'en' check (lang in ('en','ar')),
  status text not null default 'new' check (status in ('new','answered','closed')),
  note text check (note is null or char_length(note) <= 1000),
  ip_hash text,
  answered_by uuid references public.profiles(id) on delete set null,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists inquiries_created on public.inquiries (created_at desc);
create index if not exists inquiries_phone on public.inquiries (phone, created_at desc);
create index if not exists inquiries_ip on public.inquiries (ip_hash, created_at desc);
alter table public.inquiries enable row level security;
drop policy if exists inq_read on public.inquiries;
drop policy if exists inq_del on public.inquiries;
create policy inq_read on public.inquiries for select to authenticated
  using (public.is_admin() or public.is_manager() or public.is_sales());
create policy inq_del on public.inquiries for delete to authenticated using (public.is_admin());
revoke all on public.inquiries from anon;
grant select, delete on public.inquiries to authenticated;

-- Saves one question. Limits: 3 per mobile number and 5 per connection each hour, 300 a day in total.
create or replace function public.submit_inquiry(p_name text, p_asker text, p_phone text, p_email text, p_question text, p_lang text, p_ip text)
returns text language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.inquiries where phone = p_phone and created_at > now() - interval '1 hour') >= 3 then return 'limit'; end if;
  if p_ip is not null and (select count(*) from public.inquiries where ip_hash = p_ip and created_at > now() - interval '1 hour') >= 5 then return 'limit'; end if;
  if (select count(*) from public.inquiries where created_at > now() - interval '1 day') >= 300 then return 'busy'; end if;
  insert into public.inquiries (name, asker, phone, email, question, lang, ip_hash)
  values (left(btrim(p_name), 80), case when p_asker = 'parent' then 'parent' else 'student' end, p_phone,
          nullif(left(lower(btrim(coalesce(p_email,''))), 120), ''), left(btrim(p_question), 1500),
          case when p_lang = 'ar' then 'ar' else 'en' end, p_ip);
  return 'ok';
end $$;
revoke all on function public.submit_inquiry(text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_inquiry(text,text,text,text,text,text,text) to service_role;

-- The admin or sales marks a question answered or closed and keeps a note.
create or replace function public.answer_inquiry(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_sales()) then raise exception 'not allowed'; end if;
  if p_status not in ('new','answered','closed') then raise exception 'bad status'; end if;
  update public.inquiries set status = p_status,
    note = nullif(left(btrim(coalesce(p_note,'')), 1000), ''),
    answered_by = case when p_status = 'new' then null else auth.uid() end,
    answered_at = case when p_status = 'new' then null else now() end
  where id = p_id;
end $$;
revoke all on function public.answer_inquiry(uuid,text,text) from public, anon;
grant execute on function public.answer_inquiry(uuid,text,text) to authenticated;

-- ================================================================
-- Round 8: student code welcome, test accounts, course covers
-- (same as update_2026-12-13g_round8.sql)

-- ============ 1) the student code is shown once, in a welcome card ============
do $m$ begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'profiles' and column_name = 'code_seen') then
    alter table public.profiles add column code_seen boolean not null default false;
    -- students who already had an account saw their code on the dashboard before this update
    update public.profiles set code_seen = true;
  end if;
end $m$;

create or replace function public.mark_code_seen() returns void
language sql security definer set search_path = public as $$
  update public.profiles set code_seen = true where id = auth.uid() and not code_seen
$$;
revoke all on function public.mark_code_seen() from public, anon;
grant execute on function public.mark_code_seen() to authenticated;

-- ============ 2) test accounts the admin uses to see the site as a student or a team member ============
alter table public.profiles add column if not exists is_test boolean not null default false;
alter table public.profiles add column if not exists test_owner uuid references public.profiles(id) on delete set null;
create index if not exists profiles_test on public.profiles (is_test) where is_test;

-- one-time tickets that let the admin come back from a test account (used by the server only)
create table if not exists public.test_switches (
  nonce text primary key check (nonce ~ '^[a-f0-9]{64}$'),
  admin_id uuid not null references public.profiles(id) on delete cascade,
  test_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table public.test_switches enable row level security;
revoke all on public.test_switches from anon, authenticated;

create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone and old.phone is not null then raise exception 'not allowed'; end if;
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
    if new.staff_track is distinct from old.staff_track then raise exception 'not allowed'; end if;
    if new.student_code is distinct from old.student_code then raise exception 'not allowed'; end if;
    if new.max_devices is distinct from old.max_devices then raise exception 'not allowed'; end if;
    if new.is_test is distinct from old.is_test or new.test_owner is distinct from old.test_owner then raise exception 'not allowed'; end if;
    -- the welcome card with the student code: a student may only mark it as seen, never bring it back
    if new.code_seen is distinct from old.code_seen and not new.code_seen then raise exception 'not allowed'; end if;
    if new.removed_at is distinct from old.removed_at or new.removed_was_blocked is distinct from old.removed_was_blocked then raise exception 'not allowed'; end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and (new.avatar_path not like (new.id::text || '/%') or new.avatar_path like '%..%') then
      raise exception 'not allowed';
    end if;
  end if;
  if new.student_code is null then new.student_code := coalesce(old.student_code, public.gen_student_code()); end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

-- test students: no device limit, no device alerts
create or replace function public.register_device(p_device text, p_label text) returns text
language plpgsql security definer set search_path = public as $$
declare me record; d record; n int; lbl text := nullif(left(btrim(coalesce(p_label, '')), 80), '');
begin
  select id, role, blocked, max_devices, full_name, is_test into me from public.profiles where id = auth.uid() for update;
  if me is null or me.role <> 'student' or me.blocked or me.is_test then return 'ok'; end if;
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{16,64}$' then return 'limit'; end if;
  select * into d from public.student_devices where student_id = me.id and device_id = p_device;
  if d is not null then
    if d.revoked then return 'removed'; end if;
    if now() - d.last_seen > interval '5 minutes' then
      update public.student_devices set last_seen = now(), label = coalesce(lbl, label) where id = d.id;
    end if;
    return 'ok';
  end if;
  select count(*) into n from public.student_devices where student_id = me.id and not revoked;
  if n >= me.max_devices then
    if not exists (select 1 from public.admin_alerts where student_id = me.id and kind = 'device_limit'
                   and device_id = p_device and created_at > now() - interval '1 day') then
      insert into public.admin_alerts (kind, student_id, device_id, message)
      values ('device_limit', me.id, p_device, left(coalesce(me.full_name, '') || ' tried to sign in on another device (' || coalesce(lbl, 'unknown device') || ') but already uses ' || n || '.', 300));
    end if;
    return 'limit';
  end if;
  insert into public.student_devices (student_id, device_id, label) values (me.id, p_device, lbl);
  if n >= 1 then
    insert into public.admin_alerts (kind, student_id, device_id, message)
    values ('new_device', me.id, p_device, left(coalesce(me.full_name, '') || ' signed in on a new device (' || coalesce(lbl, 'unknown device') || '). Devices now: ' || (n + 1) || ' of ' || me.max_devices || '.', 300));
  end if;
  return 'ok';
end $$;

-- team activity numbers leave out test accounts
create or replace function public.staff_stats(p_from timestamptz, p_to timestamptz)
returns table (staff_id uuid, replies bigint, chats_answered bigint, chats_ended bigint, minutes bigint)
language sql stable security definer set search_path = public as $$
  select p.id,
    (select count(*) from public.chat_messages m where m.sender_id = p.id and m.from_staff and m.created_at >= p_from and m.created_at < p_to),
    (select count(distinct m.chat_id) from public.chat_messages m where m.sender_id = p.id and m.from_staff and m.created_at >= p_from and m.created_at < p_to),
    (select count(*) from public.chats c where c.ended_by = p.id and c.ended_at >= p_from and c.ended_at < p_to),
    (select coalesce(sum(a.minutes), 0) from public.staff_activity a where a.staff_id = p.id
       and a.day >= (p_from at time zone 'Africa/Cairo')::date and a.day <= (p_to at time zone 'Africa/Cairo')::date)
  from public.profiles p
  where p.role in ('teacher','assistant','admin','manager','sales') and not p.is_test and (public.is_admin() or public.is_manager())
$$;

create or replace function public.staff_alerts()
returns table (waiting bigint, late bigint, oldest timestamptz, newest timestamptz)
language sql stable security definer set search_path = public as $$
  select count(*), count(*) filter (where c.waiting_since < now() - make_interval(mins => (select late_minutes from public.assistant_pay_rules where id))),
    min(c.waiting_since), max(c.waiting_since)
  from public.chats c
  where c.status = 'open' and c.waiting_since is not null and auth.uid() is not null
    and public.staff_can_chat(auth.uid(), c.subject_id)
    -- test students' questions only alert test team accounts, and the other way round
    and coalesce((select s.is_test from public.profiles s where s.id = c.student_id), false)
        = coalesce((select m.is_test from public.profiles m where m.id = auth.uid()), false)
$$;

-- lesson watch counts leave out test students
create or replace function public.log_lesson_view(p_lesson uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  if p_kind not in ('open','play') then return; end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked and not is_test) then return; end if;
  if not public.can_view_lesson(auth.uid(), p_lesson) then return; end if;
  select * into v from public.lesson_views where student_id = auth.uid() and lesson_id = p_lesson for update;
  if v is null then
    insert into public.lesson_views (student_id, lesson_id, opens, plays)
    values (auth.uid(), p_lesson, case when p_kind = 'open' then 1 else 0 end, case when p_kind = 'play' then 1 else 0 end)
    on conflict do nothing;
  elsif p_kind = 'open' then
    -- a reload within 30 seconds is not a new view
    update public.lesson_views set opens = opens + case when now() - last_at >= interval '30 seconds' then 1 else 0 end, last_at = now()
    where student_id = auth.uid() and lesson_id = p_lesson;
  else
    update public.lesson_views set plays = plays + 1, last_at = now() where student_id = auth.uid() and lesson_id = p_lesson;
  end if;
end $$;

-- no money lines for test accounts or for chats of test students
create or replace function public.pay_ledger_skip_tests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind in ('session','late','noreply') and (
       coalesce((select is_test from public.profiles where id = new.staff_id), false)
       or coalesce((select s.is_test from public.chats c join public.profiles s on s.id = c.student_id where c.id = new.chat_id), false)) then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists pay_ledger_skip_tests on public.pay_ledger;
create trigger pay_ledger_skip_tests before insert on public.pay_ledger
  for each row execute function public.pay_ledger_skip_tests();

-- ============ 3) a cover picture for each course ============
alter table public.subjects add column if not exists cover_path text;
alter table public.subjects drop constraint if exists subjects_cover_path_check;
alter table public.subjects add constraint subjects_cover_path_check
  check (cover_path is null or (cover_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$'));
-- course pictures are shown on public pages; only the server uploads them
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', true, 1048576, array['image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ===== update 2026-12-13h (round 10) =====
-- BoUdy Academy, update 13h (round 10). Safe to run more than once. Run after 13g.
-- 1) tracks: 3rd preparatory, order of tracks, faculty and study year
-- 2) Thanaweya Amma and prep: English only
-- 3) new high school / prep accounts wait for the admin's approval; a university student can only move to another university
-- 4) lectures, reviews, books: several videos and PDFs each; reviews and lectures get a price and discount
-- 5) exams: pictures in questions, written answers as photos / PDF, model answer per question
-- 6) assistants' working hours; the admin team can also work in sales; referral codes, coupons, link visits

-- ============ 1) tracks ============
alter table public.universities drop constraint if exists universities_kind_check;
alter table public.universities add constraint universities_kind_check check (kind in ('school','prep','uni'));
alter table public.universities add column if not exists position int not null default 100;

insert into public.universities (name, short, kind, position)
select 'Third Preparatory', 'Prep 3', 'prep', 3
where not exists (select 1 from public.universities where kind = 'prep');

-- order: Misr University for Science and Technology, Thanaweya Amma, 3rd preparatory, then the other universities
update public.universities set position = 1 where kind = 'uni' and (name ilike 'Misr University for Science%' or short ilike 'MUST');
update public.universities set position = 2 where kind = 'school' and position = 100;
update public.universities set position = 3 where kind = 'prep' and position = 100;

alter table public.profiles drop constraint if exists profiles_staff_track_check;
alter table public.profiles add constraint profiles_staff_track_check check (staff_track is null or staff_track in ('school','prep','uni'));

-- faculty: cs | science | eng ; study year: sec1..sec3 (Thanaweya Amma), prep3 (preparatory), p / 1..4 (university; p = engineering preparatory year)
alter table public.profiles add column if not exists faculty text;
alter table public.profiles add column if not exists study_year text;
alter table public.profiles drop constraint if exists profiles_faculty_check;
alter table public.profiles add constraint profiles_faculty_check check (faculty is null or faculty in ('cs','science','eng'));
alter table public.profiles drop constraint if exists profiles_study_year_check;
alter table public.profiles add constraint profiles_study_year_check check (study_year is null or study_year in ('sec1','sec2','sec3','prep3','p','1','2','3','4'));
update public.profiles set study_year = case grade when 'Grade 1' then 'sec1' when 'Grade 2' then 'sec2' when 'Grade 3' then 'sec3' end
  where study_year is null and grade in ('Grade 1','Grade 2','Grade 3');

-- a course can be for one faculty and / or one study year (empty = everyone in the track)
alter table public.subjects add column if not exists faculty text;
alter table public.subjects add column if not exists level text;
alter table public.subjects drop constraint if exists subjects_faculty_check;
alter table public.subjects add constraint subjects_faculty_check check (faculty is null or faculty in ('cs','science','eng'));
alter table public.subjects drop constraint if exists subjects_level_check;
alter table public.subjects add constraint subjects_level_check check (level is null or level in ('sec1','sec2','sec3','prep3','p','1','2','3','4'));

-- ============ 2) Thanaweya Amma and preparatory: English only ============
-- the 12 other starter subjects are deleted only when nothing at all was added to them; otherwise they stay hidden
do $$
declare s record; c record; n bigint; used boolean;
begin
  for s in select sj.id from public.subjects sj join public.universities u on u.id = sj.university_id
           where u.kind = 'school' and not (sj.name ilike 'english%' or coalesce(sj.code,'') ilike 'eng') loop
    used := false;
    for c in select cl.relname tbl, a.attname col
             from pg_constraint k join pg_class cl on cl.oid = k.conrelid join pg_namespace ns on ns.oid = cl.relnamespace
             join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
             where k.contype = 'f' and k.confrelid = 'public.subjects'::regclass and ns.nspname = 'public'
               and cl.relname not in ('staff_subjects','access_overrides') loop
      execute format('select count(*) from public.%I where %I = $1', c.tbl, c.col) into n using s.id;
      if n > 0 then used := true; exit; end if;
    end loop;
    if used then
      update public.subjects set published = false where id = s.id;
    else
      delete from public.subjects where id = s.id;
    end if;
  end loop;
end $$;

-- English for Thanaweya Amma is shown to students; an English course for the 3rd preparatory year is added (same teacher)
update public.subjects sj set published = true from public.universities u
  where u.id = sj.university_id and u.kind = 'school' and (sj.name ilike 'english%' or coalesce(sj.code,'') ilike 'eng');
insert into public.subjects (university_id, teacher_id, name, code, color, published)
select pu.id, coalesce(e.teacher_id, (select id from public.profiles where role = 'admin' order by created_at limit 1)), 'English', 'ENG', '#1d4ed8', true
from public.universities pu
left join lateral (select sj.teacher_id from public.subjects sj join public.universities u on u.id = sj.university_id
                   where u.kind = 'school' and sj.name ilike 'english%' limit 1) e on true
where pu.kind = 'prep'
  and not exists (select 1 from public.subjects x where x.university_id = pu.id)
  and coalesce(e.teacher_id, (select id from public.profiles where role = 'admin' order by created_at limit 1)) is not null;

-- ============ 3) approval for high school and prep; moving between tracks ============
alter table public.profiles add column if not exists approval text not null default 'approved';
alter table public.profiles drop constraint if exists profiles_approval_check;
alter table public.profiles add constraint profiles_approval_check check (approval in ('pending','approved','rejected'));
-- where the student came from (a referral code from a shared link)
alter table public.profiles add column if not exists ref_code text;
alter table public.profiles drop constraint if exists profiles_ref_code_check;
alter table public.profiles add constraint profiles_ref_code_check check (ref_code is null or ref_code ~ '^[A-Z0-9]{3,16}$');

-- a student waiting for approval (or rejected) sees nothing of the courses
create or replace function public.me_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select not blocked and role <> 'sales' and (role <> 'student' or approval = 'approved')
    from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.student_ok(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select not blocked and (role <> 'student' or approval = 'approved') from public.profiles where id = p_student), false)
$$;

create or replace function public.has_subject_access(p_student uuid, p_subject uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare ov text;
begin
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  if not public.student_ok(p_student) then return false; end if;
  select state into ov from public.access_overrides
    where student_id = p_student and subject_id = p_subject and lesson_id is null;
  if ov = 'locked' then return false; end if;
  if ov in ('open','all') then return true; end if;
  return exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = p_subject and now() between starts_at and ends_at);
end $$;

create or replace function public.can_view_lesson(p_student uuid, p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare l record; r text; lov text; sov text;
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
  if sov = 'all' or lov = 'open' then return true; end if;
  if exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = l.subject_id and now() between starts_at and ends_at) then return true; end if;
  return l.free_preview;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uni uuid;
  uk text;
  gp text := nullif(btrim(m->>'guardian_phone'), '');
  fac text := nullif(m->>'faculty', '');
  yr text := nullif(m->>'study_year', '');
  rc text := upper(nullif(btrim(m->>'ref_code'), ''));
begin
  begin uni := nullif(m->>'university_id','')::uuid; exception when others then uni := null; end;
  select kind into uk from public.universities where id = uni;
  if uk is null then uni := null; end if;
  if gp is not null and gp !~ '^01[0125][0-9]{8}$' then gp := null; end if;
  if fac is not null and (uk is distinct from 'uni' or fac not in ('cs','science','eng')) then fac := null; end if;
  if yr is not null and not (
       (uk = 'school' and yr in ('sec1','sec2','sec3'))
    or (uk = 'prep' and yr = 'prep3')
    or (uk = 'uni' and (yr in ('1','2','3','4') or (yr = 'p' and fac = 'eng')))) then yr := null; end if;
  if uk = 'prep' then yr := 'prep3'; end if;
  if rc is not null and rc !~ '^[A-Z0-9]{3,16}$' then rc := null; end if;
  insert into public.profiles (id, full_name, phone, email, role, university_id, guardian_name, guardian_phone, city, school_name, grade, lang,
                               faculty, study_year, approval, ref_code)
  values (new.id,
          left(coalesce(m->>'full_name',''), 80),
          nullif(m->>'phone',''),
          lower(new.email),
          'student',
          uni,
          nullif(left(btrim(coalesce(m->>'guardian_name','')), 80), ''),
          gp,
          nullif(left(btrim(coalesce(m->>'city','')), 60), ''),
          nullif(left(btrim(coalesce(m->>'school_name','')), 120), ''),
          nullif(left(btrim(coalesce(m->>'grade','')), 40), ''),
          case when m->>'lang' = 'ar' then 'ar' else 'en' end,
          fac, yr,
          case when uk in ('school','prep') then 'pending' else 'approved' end,
          rc);
  return new;
end $$;

create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare ok_kind text; nk_kind text;
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone and old.phone is not null then raise exception 'not allowed'; end if;
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
    if new.staff_track is distinct from old.staff_track then raise exception 'not allowed'; end if;
    if new.student_code is distinct from old.student_code then raise exception 'not allowed'; end if;
    if new.max_devices is distinct from old.max_devices then raise exception 'not allowed'; end if;
    if new.is_test is distinct from old.is_test or new.test_owner is distinct from old.test_owner then raise exception 'not allowed'; end if;
    if new.approval is distinct from old.approval or new.ref_code is distinct from old.ref_code then raise exception 'not allowed'; end if;
    -- the welcome card with the student code: a student may only mark it as seen, never bring it back
    if new.code_seen is distinct from old.code_seen and not new.code_seen then raise exception 'not allowed'; end if;
    if new.removed_at is distinct from old.removed_at or new.removed_was_blocked is distinct from old.removed_was_blocked then raise exception 'not allowed'; end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and (new.avatar_path not like (new.id::text || '/%') or new.avatar_path like '%..%') then
      raise exception 'not allowed';
    end if;
    -- moving to another track: a university student only to another university; high school and prep stay where the admin approved them
    if new.university_id is distinct from old.university_id and old.university_id is not null then
      select kind into ok_kind from public.universities where id = old.university_id;
      select kind into nk_kind from public.universities where id = new.university_id;
      if not (ok_kind = 'uni' and nk_kind = 'uni') then raise exception 'not allowed'; end if;
    end if;
    if new.faculty is distinct from old.faculty and new.faculty is not null
       and coalesce((select kind from public.universities where id = new.university_id), '') <> 'uni' then raise exception 'not allowed'; end if;
  end if;
  if new.student_code is null then new.student_code := coalesce(old.student_code, public.gen_student_code()); end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

-- ============ 4) lectures, reviews and books: any number of videos and PDFs ============
alter table public.lessons add column if not exists price numeric(10,2) not null default 0;
alter table public.lessons add column if not exists discount_on boolean not null default false;
alter table public.lessons add column if not exists discount_price numeric(10,2);
alter table public.lessons drop constraint if exists lessons_price_check;
alter table public.lessons add constraint lessons_price_check check (price >= 0 and (discount_price is null or discount_price >= 0));

alter table public.reviews add column if not exists price numeric(10,2) not null default 0;
alter table public.reviews add column if not exists discount_on boolean not null default false;
alter table public.reviews add column if not exists discount_price numeric(10,2);
alter table public.reviews add column if not exists free boolean not null default false;
alter table public.reviews add column if not exists position int not null default 1;
alter table public.reviews drop constraint if exists reviews_price_check;
alter table public.reviews add constraint reviews_price_check check (price >= 0 and (discount_price is null or discount_price >= 0));

create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references public.lessons(id) on delete cascade,
  review_id uuid references public.reviews(id) on delete cascade,
  material_id uuid references public.materials(id) on delete cascade,
  -- video | sheet (PDF) | solution_pdf | solution_video | questions (PDF) | answers (PDF)
  kind text not null check (kind in ('video','sheet','solution_pdf','solution_video','questions','answers')),
  title text check (title is null or char_length(title) <= 120),
  file_path text check (file_path is null or (file_path !~ '\.\.' and char_length(file_path) <= 300)),
  position int not null default 1,
  created_at timestamptz not null default now(),
  check (num_nonnulls(lesson_id, review_id, material_id) = 1)
);
create index if not exists content_items_lesson on public.content_items (lesson_id, position);
create index if not exists content_items_review on public.content_items (review_id, position);
create index if not exists content_items_material on public.content_items (material_id, position);
-- the YouTube / Google Drive link of each item: never readable by students (the server hands out the player)
create table if not exists public.content_item_links (
  item_id uuid primary key references public.content_items(id) on delete cascade,
  url text check (url is null or char_length(url) <= 500)
);
alter table public.content_items enable row level security;
alter table public.content_item_links enable row level security;

create or replace function public.content_item_subject(p_item uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(l.subject_id, r.subject_id, m.subject_id)
  from public.content_items i
  left join public.lessons l on l.id = i.lesson_id
  left join public.reviews r on r.id = i.review_id
  left join public.materials m on m.id = i.material_id
  where i.id = p_item
$$;

drop policy if exists ci_read on public.content_items;
drop policy if exists ci_write on public.content_items;
create policy ci_read on public.content_items for select to authenticated using (public.me_active() or public.is_manager());
create policy ci_write on public.content_items for all to authenticated
  using (public.owns_subject(coalesce((select subject_id from public.lessons where id = lesson_id),
                                      (select subject_id from public.reviews where id = review_id),
                                      (select subject_id from public.materials where id = material_id))))
  with check (public.owns_subject(coalesce((select subject_id from public.lessons where id = lesson_id),
                                           (select subject_id from public.reviews where id = review_id),
                                           (select subject_id from public.materials where id = material_id))));
drop policy if exists cil_staff on public.content_item_links;
create policy cil_staff on public.content_item_links for all to authenticated
  using (public.owns_subject(public.content_item_subject(item_id))) with check (public.owns_subject(public.content_item_subject(item_id)));
grant select, insert, update, delete on public.content_items, public.content_item_links to authenticated;

-- reviews are opened one by one for each student (after payment), or for everyone as free
create table if not exists public.review_access (
  student_id uuid not null references public.profiles(id) on delete cascade,
  review_id uuid not null references public.reviews(id) on delete cascade,
  state text not null check (state in ('open','free','locked')),
  created_at timestamptz not null default now(),
  primary key (student_id, review_id)
);
alter table public.review_access enable row level security;
drop policy if exists ra_read on public.review_access;
drop policy if exists ra_staff on public.review_access;
create policy ra_read on public.review_access for select to authenticated
  using (student_id = auth.uid() or public.owns_subject((select subject_id from public.reviews where id = review_id)) or public.is_manager());
create policy ra_staff on public.review_access for all to authenticated
  using (public.owns_subject((select subject_id from public.reviews where id = review_id)))
  with check (public.owns_subject((select subject_id from public.reviews where id = review_id)));
grant select, insert, update, delete on public.review_access to authenticated;

-- may this student open this review? (staff: their own courses)
create or replace function public.can_view_review(p_student uuid, p_review uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare rv record; r text; st text; sov text;
begin
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  select role into r from public.profiles where id = p_student and not blocked;
  if r is null then return false; end if;
  select * into rv from public.reviews where id = p_review;
  if rv is null then return false; end if;
  if r in ('teacher','admin') then return public.staff_has_subject(p_student, rv.subject_id); end if;
  if r <> 'student' or not public.student_ok(p_student) then return false; end if;
  select state into st from public.review_access where student_id = p_student and review_id = p_review;
  if st = 'locked' then return false; end if;
  if st in ('open','free') or rv.free then return true; end if;
  select state into sov from public.access_overrides where student_id = p_student and subject_id = rv.subject_id and lesson_id is null;
  if sov = 'locked' then return false; end if;
  if sov = 'all' then return true; end if;
  return exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = rv.subject_id and now() between starts_at and ends_at);
end $$;

create or replace function public.can_view_item(p_student uuid, p_item uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare i record;
begin
  select * into i from public.content_items where id = p_item;
  if i is null then return false; end if;
  if i.lesson_id is not null then return public.can_view_lesson(p_student, i.lesson_id); end if;
  if i.review_id is not null then return public.can_view_review(p_student, i.review_id); end if;
  return public.has_subject_access(p_student, (select subject_id from public.materials where id = i.material_id))
      or exists (select 1 from public.profiles p where p.id = p_student and p.role in ('teacher','admin')
                 and public.staff_has_subject(p_student, (select subject_id from public.materials where id = i.material_id)));
end $$;

-- ============ 5) exams ============
alter table public.exam_questions add column if not exists image_path text;
alter table public.exam_questions drop constraint if exists exam_questions_image_path_check;
alter table public.exam_questions add constraint exam_questions_image_path_check
  check (image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$');
alter table public.exam_responses add column if not exists files text[];
alter table public.exam_responses drop constraint if exists exam_responses_files_check;
alter table public.exam_responses add constraint exam_responses_files_check check (files is null or cardinality(files) <= 10);

-- the model answer of each question: students see it only after the exam has ended for them
create table if not exists public.exam_explanations (
  question_id uuid primary key references public.exam_questions(id) on delete cascade,
  body text check (body is null or char_length(body) <= 4000),
  image_path text check (image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$')
);
alter table public.exam_explanations enable row level security;

-- has the exam ended for the signed-in student? (closing time passed, or no closing time and they handed in)
create or replace function public.exam_over_for_me(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.me_active() and exists (select 1 from public.exam_attempts a where a.exam_id = e.id and a.student_id = auth.uid() and a.status <> 'in_progress')
       and ((e.closes_at is not null and e.closes_at <= now()) or e.closes_at is null)
    from public.exams e where e.id = p_exam), false)
$$;

drop policy if exists exx_read on public.exam_explanations;
drop policy if exists exx_write on public.exam_explanations;
create policy exx_read on public.exam_explanations for select to authenticated using (
  public.grades_exam((select exam_id from public.exam_questions where id = question_id))
  or public.exam_over_for_me((select exam_id from public.exam_questions where id = question_id)));
create policy exx_write on public.exam_explanations for all to authenticated
  using (public.owns_exam((select exam_id from public.exam_questions where id = question_id)))
  with check (public.owns_exam((select exam_id from public.exam_questions where id = question_id)));
grant select, insert, update, delete on public.exam_explanations to authenticated;

-- pictures in questions (teachers upload; shown through short signed links) and students' answer photos / PDFs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-media', 'exam-media', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-answers', 'exam-answers', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists exam_media_ins on storage.objects;
drop policy if exists exam_media_del on storage.objects;
create policy exam_media_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'exam-media' and public.owns_exam(((storage.foldername(name))[1])::uuid));
create policy exam_media_del on storage.objects for delete to authenticated using (
  bucket_id = 'exam-media' and public.owns_exam(((storage.foldername(name))[1])::uuid));
-- a student uploads only into <own id>/<own attempt that is still open>/...
drop policy if exists exam_ans_ins on storage.objects;
create policy exam_ans_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'exam-answers' and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.exam_attempts a where a.id::text = (storage.foldername(name))[2]
              and a.student_id = auth.uid() and a.status = 'in_progress'));

create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a record; q record; k int; v jsonb; ch int; ok boolean; auto numeric := 0; mx numeric := 0; essays int := 0; fl text[]; f text;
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
      fl := null;
      if jsonb_typeof(v->'files') = 'array' then
        for f in select jsonb_array_elements_text(v->'files') loop
          -- only files the student uploaded for this attempt
          if f like (auth.uid()::text || '/' || a.id::text || '/%') and f !~ '\.\.' and char_length(f) <= 200
             and exists (select 1 from storage.objects o where o.bucket_id = 'exam-answers' and o.name = f)
             and coalesce(cardinality(fl), 0) < 10 then
            fl := array_append(fl, f);
          end if;
        end loop;
      end if;
      insert into public.exam_responses (attempt_id, question_id, answer, files)
      values (a.id, q.id, nullif(left(btrim(coalesce(v->>'text', '')), 10000), ''), fl);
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

-- ============ 6) team: working hours, sales for the admin team, referral codes, coupons, link visits ============
-- shifts in Cairo time; minutes from midnight; no shifts at all = always on duty
create table if not exists public.staff_shifts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles(id) on delete cascade,
  dow int not null check (dow between 0 and 6),            -- 0 = Sunday
  start_min int not null check (start_min between 0 and 1439),
  end_min int not null check (end_min between 1 and 1440),
  check (end_min > start_min)
);
create index if not exists staff_shifts_staff on public.staff_shifts (staff_id, dow);
alter table public.staff_shifts enable row level security;
drop policy if exists sh_read on public.staff_shifts;
drop policy if exists sh_admin on public.staff_shifts;
create policy sh_read on public.staff_shifts for select to authenticated using (staff_id = auth.uid() or public.is_admin() or public.is_manager());
create policy sh_admin on public.staff_shifts for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.staff_shifts to authenticated;

create or replace function public.on_shift(p_staff uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.staff_shifts where staff_id = p_staff)
    or exists (select 1 from public.staff_shifts s
               where s.staff_id = p_staff
                 and s.dow = extract(dow from (now() at time zone 'Africa/Cairo'))::int
                 and (extract(hour from (now() at time zone 'Africa/Cairo')) * 60 + extract(minute from (now() at time zone 'Africa/Cairo')))::int
                     >= s.start_min
                 and (extract(hour from (now() at time zone 'Africa/Cairo')) * 60 + extract(minute from (now() at time zone 'Africa/Cairo')))::int
                     < s.end_min)
$$;

-- waiting questions alert only assistants who are on duty now (teachers and the admin always)
create or replace function public.staff_alerts()
returns table (waiting bigint, late bigint, oldest timestamptz, newest timestamptz)
language sql stable security definer set search_path = public as $$
  select count(*), count(*) filter (where c.waiting_since < now() - make_interval(mins => (select late_minutes from public.assistant_pay_rules where id))),
    min(c.waiting_since), max(c.waiting_since)
  from public.chats c
  where c.status = 'open' and c.waiting_since is not null and auth.uid() is not null
    and public.staff_can_chat(auth.uid(), c.subject_id)
    and (coalesce((select role from public.profiles where id = auth.uid()), '') <> 'assistant' or public.on_shift(auth.uid()))
    -- test students' questions only alert test team accounts, and the other way round
    and coalesce((select s.is_test from public.profiles s where s.id = c.student_id), false)
        = coalesce((select m.is_test from public.profiles m where m.id = auth.uid()), false)
$$;

-- the sales team, and the admin team (who also does sales)
create or replace function public.sales_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('sales','manager') and not blocked from public.profiles where id = auth.uid()), false)
$$;

drop policy if exists sg_read on public.sales_groups;
drop policy if exists sg_ins on public.sales_groups;
drop policy if exists sg_upd on public.sales_groups;
drop policy if exists sg_del on public.sales_groups;
create policy sg_read on public.sales_groups for select to authenticated using (public.sales_member() or public.is_admin());
create policy sg_ins on public.sales_groups for insert to authenticated with check ((public.sales_member() or public.is_admin()) and added_by = auth.uid());
create policy sg_upd on public.sales_groups for update to authenticated
  using ((public.sales_member() and added_by = auth.uid()) or public.is_admin()) with check ((public.sales_member() and added_by = auth.uid()) or public.is_admin());
create policy sg_del on public.sales_groups for delete to authenticated using ((public.sales_member() and added_by = auth.uid()) or public.is_admin());

drop policy if exists sc_read on public.sales_contacts;
drop policy if exists sc_ins on public.sales_contacts;
drop policy if exists sc_upd on public.sales_contacts;
drop policy if exists sc_del on public.sales_contacts;
create policy sc_read on public.sales_contacts for select to authenticated using (public.sales_member() or public.is_admin());
create policy sc_ins on public.sales_contacts for insert to authenticated with check ((public.sales_member() or public.is_admin()) and added_by = auth.uid());
create policy sc_upd on public.sales_contacts for update to authenticated
  using ((public.sales_member() and added_by = auth.uid()) or public.is_admin()) with check ((public.sales_member() and added_by = auth.uid()) or public.is_admin());
create policy sc_del on public.sales_contacts for delete to authenticated using ((public.sales_member() and added_by = auth.uid()) or public.is_admin());

drop policy if exists si_read on public.sales_ideas;
drop policy if exists si_ins on public.sales_ideas;
drop policy if exists si_del on public.sales_ideas;
create policy si_read on public.sales_ideas for select to authenticated using (public.sales_member() or public.is_admin());
create policy si_ins on public.sales_ideas for insert to authenticated
  with check ((public.sales_member() or public.is_admin()) and added_by = auth.uid() and status = 'new' and admin_comment is null and decided_at is null);
create policy si_del on public.sales_ideas for delete to authenticated
  using ((public.sales_member() and added_by = auth.uid() and status = 'new') or public.is_admin());

-- leads: the sales team follows up visitor questions (status and a note)
alter table public.inquiries add column if not exists lead_status text not null default 'new';
alter table public.inquiries drop constraint if exists inquiries_lead_status_check;
alter table public.inquiries add constraint inquiries_lead_status_check check (lead_status in ('new','contacted','interested','joined','not_interested'));
alter table public.inquiries add column if not exists ref_code text;
create or replace function public.set_lead(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.sales_member() or public.is_admin()) then raise exception 'not allowed'; end if;
  if p_status not in ('new','contacted','interested','joined','not_interested') then raise exception 'bad status'; end if;
  update public.inquiries set lead_status = p_status, note = nullif(left(btrim(coalesce(p_note,'')), 1000), '') where id = p_id;
end $$;
revoke all on function public.set_lead(uuid, text, text) from public, anon;
grant execute on function public.set_lead(uuid, text, text) to authenticated;

-- referral codes: each sales member shares links with their own code
create table if not exists public.referral_codes (
  code text primary key check (code ~ '^[A-Z0-9]{3,16}$'),
  owner_id uuid references public.profiles(id) on delete set null default auth.uid(),
  label text check (label is null or char_length(label) <= 80),
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;
drop policy if exists rc_read on public.referral_codes;
drop policy if exists rc_ins on public.referral_codes;
drop policy if exists rc_del on public.referral_codes;
create policy rc_read on public.referral_codes for select to authenticated using (public.sales_member() or public.is_admin());
create policy rc_ins on public.referral_codes for insert to authenticated with check ((public.sales_member() or public.is_admin()) and owner_id = auth.uid());
create policy rc_del on public.referral_codes for delete to authenticated using ((public.sales_member() and owner_id = auth.uid()) or public.is_admin());
grant select, insert, delete on public.referral_codes to authenticated;

-- coupons: written in the WhatsApp message; the admin applies the discount by hand when the student pays
create table if not exists public.coupons (
  code text primary key check (code ~ '^[A-Z0-9]{3,16}$'),
  percent int check (percent is null or percent between 1 and 90),
  amount numeric(10,2) check (amount is null or amount > 0),
  subject_id uuid references public.subjects(id) on delete cascade,
  expires_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0 check (uses >= 0),
  active boolean not null default true,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (num_nonnulls(percent, amount) = 1)
);
alter table public.coupons enable row level security;
drop policy if exists cp_read on public.coupons;
drop policy if exists cp_admin on public.coupons;
create policy cp_read on public.coupons for select to authenticated using (public.sales_member() or public.is_admin());
create policy cp_admin on public.coupons for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.coupons to authenticated;

-- visits from shared links (written only by the server; no names, no addresses)
create table if not exists public.link_visits (
  id bigint generated always as identity primary key,
  ref_code text check (ref_code is null or ref_code ~ '^[A-Z0-9]{3,16}$'),
  utm_source text check (utm_source is null or char_length(utm_source) <= 40),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) <= 60),
  path text check (path is null or char_length(path) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists link_visits_created on public.link_visits (created_at desc);
alter table public.link_visits enable row level security;
drop policy if exists lv_read on public.link_visits;
create policy lv_read on public.link_visits for select to authenticated using (public.sales_member() or public.is_admin());
revoke all on public.link_visits from anon, authenticated;
grant select on public.link_visits to authenticated;

-- numbers per code / campaign: visits and new accounts
create or replace function public.campaign_stats(p_from timestamptz)
returns table (ref_code text, utm_campaign text, visits bigint, signups bigint)
language sql stable security definer set search_path = public as $$
  with v as (select coalesce(ref_code, '') rc, coalesce(utm_campaign, '') cp, count(*) n from public.link_visits
             where created_at >= p_from group by 1, 2),
       s as (select coalesce(ref_code, '') rc, count(*) n from public.profiles
             where role = 'student' and ref_code is not null and created_at >= p_from group by 1)
  select nullif(v.rc, ''), nullif(v.cp, ''), v.n, coalesce((select s.n from s where s.rc = v.rc and v.rc <> ''), 0)
  from v
  where public.sales_member() or public.is_admin()
  union all
  select s.rc, null, 0, s.n from s where not exists (select 1 from v where v.rc = s.rc) and (public.sales_member() or public.is_admin())
$$;
revoke all on function public.campaign_stats(timestamptz) from public, anon;
grant execute on function public.campaign_stats(timestamptz) to authenticated;

grant execute on function public.can_view_review(uuid, uuid), public.can_view_item(uuid, uuid), public.content_item_subject(uuid),
  public.exam_over_for_me(uuid), public.on_shift(uuid), public.sales_member(), public.student_ok(uuid) to authenticated;

-- the admin team can also answer visitor questions (they may do sales work)
create or replace function public.answer_inquiry(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.sales_member()) then raise exception 'not allowed'; end if;
  if p_status not in ('new','answered','closed') then raise exception 'bad status'; end if;
  update public.inquiries set status = p_status,
    note = nullif(left(btrim(coalesce(p_note,'')), 1000), ''),
    answered_by = case when p_status = 'new' then null else auth.uid() end,
    answered_at = case when p_status = 'new' then null else now() end
  where id = p_id;
end $$;

-- ===== update 2026-12-13i (round 11) =====
-- BoUdy Academy, update 13i (round 11). Safe to run more than once. Run after 13h.
-- 1) Thanaweya Amma: an English course for each year (1st, 2nd and 3rd secondary). More courses can be added later.
-- 2) A student can only set a study year that fits their own track.

-- ============ 1) English for 1st, 2nd and 3rd secondary ============
-- The English course made earlier for all of Thanaweya Amma becomes 3rd secondary when nothing was added to it yet.
-- If lessons or other content were already added to it, it is left for every year and no new ones are made
-- (the admin can set its year from the course's Edit page).
do $$
declare
  sch uuid;
  base record;
  c record;
  n bigint;
  used boolean := false;
  y text;
  ylabel text;
begin
  select id into sch from public.universities where kind = 'school' order by position limit 1;
  if sch is null then return; end if;
  select * into base from public.subjects
    where university_id = sch and (name ilike 'english%' or coalesce(code,'') ilike 'eng') and level is null
    order by created_at limit 1;
  if base.id is not null then
    for c in select cl.relname tbl, a.attname col
             from pg_constraint k join pg_class cl on cl.oid = k.conrelid join pg_namespace ns on ns.oid = cl.relnamespace
             join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
             where k.contype = 'f' and k.confrelid = 'public.subjects'::regclass and ns.nspname = 'public'
               and cl.relname not in ('staff_subjects','access_overrides') loop
      execute format('select count(*) from public.%I where %I = $1', c.tbl, c.col) into n using base.id;
      if n > 0 then used := true; exit; end if;
    end loop;
    if used then return; end if;
    update public.subjects set level = 'sec3', name = 'English' where id = base.id;
  end if;
  -- the teacher and the colour come from an existing English course, else the admin
  select * into base from public.subjects
    where university_id = sch and (name ilike 'english%' or coalesce(code,'') ilike 'eng')
    order by created_at limit 1;
  foreach y in array array['sec1','sec2','sec3'] loop
    if not exists (select 1 from public.subjects where university_id = sch and level = y
                   and (name ilike 'english%' or coalesce(code,'') ilike 'eng')) then
      insert into public.subjects (university_id, teacher_id, name, code, color, published, level)
      select sch, coalesce(base.teacher_id, (select id from public.profiles where role = 'admin' order by created_at limit 1)),
             'English', 'ENG', coalesce(base.color, '#1d4ed8'), true, y
      where coalesce(base.teacher_id, (select id from public.profiles where role = 'admin' order by created_at limit 1)) is not null;
    end if;
  end loop;
  -- whoever works on one Thanaweya Amma English course works on all three
  insert into public.staff_subjects (staff_id, subject_id)
  select distinct ss.staff_id, e.id
  from public.staff_subjects ss
  join public.subjects o on o.id = ss.subject_id and o.university_id = sch and (o.name ilike 'english%' or coalesce(o.code,'') ilike 'eng')
  join public.subjects e on e.university_id = sch and e.level in ('sec1','sec2','sec3') and (e.name ilike 'english%' or coalesce(e.code,'') ilike 'eng')
  on conflict do nothing;
end $$;

-- ============ 2) study year must fit the student's track ============
create or replace function public.check_study_year() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if new.study_year is null or (tg_op = 'UPDATE' and new.study_year is not distinct from old.study_year
                                and new.university_id is not distinct from old.university_id
                                and new.faculty is not distinct from old.faculty) then
    return new;
  end if;
  if new.role <> 'student' then return new; end if;
  select kind into k from public.universities where id = new.university_id;
  if not coalesce((k = 'school' and new.study_year in ('sec1','sec2','sec3'))
       or (k = 'prep' and new.study_year = 'prep3')
       or (k = 'uni' and (new.study_year in ('1','2','3','4') or (new.study_year = 'p' and coalesce(new.faculty, '') = 'eng'))), false) then
    -- a year that does not fit is cleared (faculty and year are optional at university)
    new.study_year := case when k = 'prep' then 'prep3' else null end;
  end if;
  return new;
end $$;
drop trigger if exists profiles_study_year on public.profiles;
create trigger profiles_study_year before insert or update on public.profiles
  for each row execute function public.check_study_year();

-- ============ 3) the admin assistant can approve or decline a school / prep sign-up after calling them ============
-- the admin assistant can change approval (only that) on a student's profile
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare ok_kind text; nk_kind text;
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone and old.phone is not null then raise exception 'not allowed'; end if;
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
    if new.staff_track is distinct from old.staff_track then raise exception 'not allowed'; end if;
    if new.student_code is distinct from old.student_code then raise exception 'not allowed'; end if;
    if new.max_devices is distinct from old.max_devices then raise exception 'not allowed'; end if;
    if new.is_test is distinct from old.is_test or new.test_owner is distinct from old.test_owner then raise exception 'not allowed'; end if;
    -- the admin assistant (manager) may approve or decline a waiting student too
    if (new.approval is distinct from old.approval and not (public.is_manager() and old.role = 'student'))
       or new.ref_code is distinct from old.ref_code then raise exception 'not allowed'; end if;
    -- the welcome card with the student code: a student may only mark it as seen, never bring it back
    if new.code_seen is distinct from old.code_seen and not new.code_seen then raise exception 'not allowed'; end if;
    if new.removed_at is distinct from old.removed_at or new.removed_was_blocked is distinct from old.removed_was_blocked then raise exception 'not allowed'; end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and (new.avatar_path not like (new.id::text || '/%') or new.avatar_path like '%..%') then
      raise exception 'not allowed';
    end if;
    -- moving to another track: a university student only to another university; high school and prep stay where the admin approved them
    if new.university_id is distinct from old.university_id and old.university_id is not null then
      select kind into ok_kind from public.universities where id = old.university_id;
      select kind into nk_kind from public.universities where id = new.university_id;
      if not (ok_kind = 'uni' and nk_kind = 'uni') then raise exception 'not allowed'; end if;
    end if;
    if new.faculty is distinct from old.faculty and new.faculty is not null
       and coalesce((select kind from public.universities where id = new.university_id), '') <> 'uni' then raise exception 'not allowed'; end if;
  end if;
  if new.student_code is null then new.student_code := coalesce(old.student_code, public.gen_student_code()); end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

create or replace function public.decide_signup(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  if p_to not in ('approved','rejected') then raise exception 'bad value'; end if;
  update public.profiles set approval = p_to where id = p_id and role = 'student';
end $$;
revoke all on function public.decide_signup(uuid, text) from public, anon;
grant execute on function public.decide_signup(uuid, text) to authenticated;

-- ===== update 2026-12-13j (round 12) =====
-- BoUdy Academy, update 13j (round 12). Safe to run more than once. Run after 13i.
-- The science assistant sees only the students' chats that wait for a reply (or the one he is answering now),
-- only during his working hours, and once a chat is closed it is gone for him.

-- ============ 1) which chats a team member may see ============
-- assistant: open chats in his courses, during his hours, that wait for a reply or that he has already answered;
-- everyone else on the team: as before (the admin all, a teacher his own courses)
create or replace function public.chat_visible_to_staff(p_staff uuid, p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when coalesce((select role from public.profiles where id = p_staff), '') = 'assistant' then
        c.status = 'open'
        and public.staff_can_chat(p_staff, c.subject_id)
        and public.on_shift(p_staff)
        and (c.waiting_since is not null
             or exists (select 1 from public.chat_messages m where m.chat_id = c.id and m.sender_id = p_staff))
      else public.staff_can_chat(p_staff, c.subject_id)
    end
    from public.chats c where c.id = p_chat), false)
$$;
revoke all on function public.chat_visible_to_staff(uuid, uuid) from public, anon;
grant execute on function public.chat_visible_to_staff(uuid, uuid) to authenticated, service_role;

drop policy if exists chat_read on public.chats;
create policy chat_read on public.chats for select to authenticated
  using ((student_id = auth.uid() and public.me_active()) or public.chat_visible_to_staff(auth.uid(), id));

create or replace function public.can_read_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select
      (c.student_id = auth.uid() and public.me_active())
      or public.chat_visible_to_staff(auth.uid(), c.id)
    from public.chats c where c.id = p_chat), false)
$$;

create or replace function public.can_post_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.status = 'open' and (
      (c.student_id = auth.uid() and public.student_can_chat(auth.uid(), c.subject_id))
      or (public.staff_can_chat(auth.uid(), c.subject_id) and public.chat_visible_to_staff(auth.uid(), c.id)))
    from public.chats c where c.id = p_chat), false)
$$;

create or replace function public.end_chat(p_chat uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.chats where id = p_chat for update;
  if c is null then raise exception 'not found'; end if;
  if auth.uid() is null or not public.staff_can_chat(auth.uid(), c.subject_id)
     or not public.chat_visible_to_staff(auth.uid(), c.id) then raise exception 'not allowed'; end if;
  if c.status <> 'open' then return; end if;
  update public.chats set status = 'ended', ended_by = auth.uid(), ended_at = now(), waiting_since = null where id = p_chat;
end $$;

-- ============ 2) the assistant sees a student's profile only through a chat he can see now ============
create or replace function public.staff_sees_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() and (
       exists (select 1 from public.access_overrides o where o.student_id = p_student and public.staff_has_subject(auth.uid(), o.subject_id))
    or exists (select 1 from public.subscriptions s where s.student_id = p_student and public.staff_has_subject(auth.uid(), s.subject_id))
    or exists (select 1 from public.payments y where y.student_id = p_student and public.staff_has_subject(auth.uid(), y.subject_id))
    or exists (select 1 from public.chats c where c.student_id = p_student and public.chat_visible_to_staff(auth.uid(), c.id))
    or exists (select 1 from public.exam_attempts t join public.exams e on e.id = t.exam_id
               where t.student_id = p_student and (public.staff_has_subject(auth.uid(), e.subject_id) or public.staff_can('grade', e.subject_id))))
$$;

-- ===== update 2026-12-13k (round 13) =====
-- BoUdy Academy, update 13k (round 13). Safe to run more than once. Run after 13j.
-- Printing course PDFs: closed by default. A student asks for print access to a course; the admin or the
-- admin assistant approves or declines. An approved student can print that course's PDFs (with his code on every page).

create table if not exists public.print_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  unique (student_id, subject_id)
);
create index if not exists print_requests_status on public.print_requests (status, created_at);
alter table public.print_requests enable row level security;
drop policy if exists pr_read on public.print_requests;
create policy pr_read on public.print_requests for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.is_manager());
-- no direct writes: only through the functions below
revoke all on public.print_requests from anon;
grant select on public.print_requests to authenticated;
grant all on public.print_requests to service_role;

-- may this student print the PDFs of this course?
create or replace function public.can_print(p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.student_ok(auth.uid())
    and public.has_subject_access(auth.uid(), p_subject)
    and exists (select 1 from public.print_requests r
                where r.student_id = auth.uid() and r.subject_id = p_subject and r.status = 'approved')
$$;

-- the student asks (again after a decline); only for a course that is open for him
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
  on conflict (student_id, subject_id) do update
    set status = 'pending', created_at = now(), decided_by = null, decided_at = null
    where public.print_requests.status = 'rejected';
  select status into st from public.print_requests where student_id = auth.uid() and subject_id = p_subject;
  return st;
end $$;

-- the admin or the admin assistant approves, declines, or takes printing back (back to declined)
create or replace function public.decide_print(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  if p_to not in ('approved','rejected') then raise exception 'bad value'; end if;
  update public.print_requests set status = p_to, decided_by = auth.uid(), decided_at = now() where id = p_id;
end $$;

revoke all on function public.can_print(uuid) from public, anon;
revoke all on function public.request_print(uuid) from public, anon;
revoke all on function public.decide_print(uuid, text) from public, anon;
grant execute on function public.can_print(uuid), public.request_print(uuid), public.decide_print(uuid, text) to authenticated;

-- ===== messages from the academy (broadcasts) =====
-- The admin or the admin assistant sends one message to the students he picks (one student, everyone in a
-- course, several courses, or a hand-made list). Each student sees it in his messages as "BoUdy Academy".
create table if not exists public.academy_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references public.profiles(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  audience text not null default '' check (char_length(audience) <= 300),
  created_at timestamptz not null default now()
);
create table if not exists public.academy_inbox (
  message_id uuid not null references public.academy_messages(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz,
  primary key (message_id, student_id)
);
create index if not exists academy_inbox_student on public.academy_inbox (student_id, read_at);
create index if not exists academy_messages_time on public.academy_messages (created_at desc);
alter table public.academy_messages enable row level security;
alter table public.academy_inbox enable row level security;
drop policy if exists am_read on public.academy_messages;
create policy am_read on public.academy_messages for select to authenticated using (
  public.is_admin() or public.is_manager()
  or (public.me_active() and exists (select 1 from public.academy_inbox i where i.message_id = academy_messages.id and i.student_id = auth.uid())));
drop policy if exists ai_read on public.academy_inbox;
create policy ai_read on public.academy_inbox for select to authenticated using (
  (student_id = auth.uid() and public.me_active()) or public.is_admin() or public.is_manager());
-- no direct writes: only through the functions below
revoke all on public.academy_messages, public.academy_inbox from anon;
grant select on public.academy_messages, public.academy_inbox to authenticated;
grant all on public.academy_messages, public.academy_inbox to service_role;

-- who studies what (for picking students by course): admin and admin assistant only
create or replace function public.academy_audience() returns table (subject_id uuid, student_id uuid)
language sql stable security definer set search_path = public as $$
  select x.subject_id, x.student_id from (
    select o.subject_id, o.student_id from public.access_overrides o
      where o.lesson_id is null and o.state in ('open','all')
    union
    select s.subject_id, s.student_id from public.subscriptions s where now() between s.starts_at and s.ends_at
  ) x
  join public.profiles p on p.id = x.student_id and p.role = 'student' and not p.blocked
  where (public.is_admin() or public.is_manager())
    and not exists (select 1 from public.access_overrides l where l.student_id = x.student_id
      and l.subject_id = x.subject_id and l.lesson_id is null and l.state = 'locked')
$$;

create or replace function public.send_academy_message(p_body text, p_students uuid[], p_audience text default '')
returns int language plpgsql security definer set search_path = public as $$
declare mid uuid; n int;
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  if p_body is null or char_length(btrim(p_body)) = 0 then raise exception 'empty message'; end if;
  if char_length(btrim(p_body)) > 2000 then raise exception 'message too long'; end if;
  if p_students is null or cardinality(p_students) = 0 then raise exception 'no students'; end if;
  if cardinality(p_students) > 20000 then raise exception 'too many students'; end if;
  insert into public.academy_messages (sender_id, body, audience)
    values (auth.uid(), btrim(p_body), left(coalesce(p_audience, ''), 300)) returning id into mid;
  insert into public.academy_inbox (message_id, student_id)
    select mid, p.id from public.profiles p where p.id = any(p_students) and p.role = 'student'
    on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'no students'; end if;
  return n;
end $$;

create or replace function public.read_academy_messages() returns void
language sql security definer set search_path = public as $$
  update public.academy_inbox set read_at = now() where student_id = auth.uid() and read_at is null
$$;

-- unread team replies: the student opened the chat after the last team message
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'chats' and column_name = 'student_seen_at') then
    alter table public.chats add column student_seen_at timestamptz;
    update public.chats set student_seen_at = now();
  end if;
end $$;

create or replace function public.seen_chat(p_chat uuid) returns void
language sql security definer set search_path = public as $$
  update public.chats set student_seen_at = now() where id = p_chat and student_id = auth.uid()
$$;

-- what the student has not seen yet (for the badge and the sound)
create or replace function public.my_unread() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'academy', (select count(*) from public.academy_inbox where student_id = auth.uid() and read_at is null),
    'replies', (select count(*) from public.chats where student_id = auth.uid() and last_staff_at is not null
                 and last_staff_at > coalesce(student_seen_at, '-infinity'::timestamptz)),
    'newest', greatest(
      (select max(m.created_at) from public.academy_inbox i join public.academy_messages m on m.id = i.message_id where i.student_id = auth.uid()),
      (select max(last_staff_at) from public.chats where student_id = auth.uid())))
  where public.me_active()
$$;

revoke execute on function public.academy_audience() from public, anon;
revoke execute on function public.send_academy_message(text, uuid[], text) from public, anon;
revoke execute on function public.read_academy_messages() from public, anon;
revoke execute on function public.seen_chat(uuid) from public, anon;
revoke execute on function public.my_unread() from public, anon;
grant execute on function public.academy_audience() to authenticated;
grant execute on function public.send_academy_message(text, uuid[], text) to authenticated;
grant execute on function public.read_academy_messages() to authenticated;
grant execute on function public.seen_chat(uuid) to authenticated;
grant execute on function public.my_unread() to authenticated;

-- ===== phone / computer notifications when the site is closed (web push) =====
-- One row per browser that allowed notifications. Only the server (service role) reads them to send.
create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id);
alter table public.push_subs enable row level security;
drop policy if exists ps_own_read on public.push_subs;
create policy ps_own_read on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists ps_own_del on public.push_subs;
create policy ps_own_del on public.push_subs for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subs from anon;
grant select, delete on public.push_subs to authenticated;
grant all on public.push_subs to service_role;

-- save this browser for the signed-in user (a browser that was someone else's moves to the new user)
create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.me_active() then raise exception 'not allowed'; end if;
  if (select count(*) from public.push_subs where user_id = auth.uid()) >= 10 then
    delete from public.push_subs where id in (select id from public.push_subs where user_id = auth.uid() order by created_at limit 1);
  end if;
  insert into public.push_subs (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

-- the team members who should hear about a new student message in this chat (server only)
create or replace function public.push_chat_staff(p_chat uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
  where p.role in ('admin','teacher','assistant','manager') and not p.blocked
    and public.chat_visible_to_staff(p.id, p_chat)
$$;

revoke execute on function public.save_push(text, text, text) from public, anon;
grant execute on function public.save_push(text, text, text) to authenticated;
revoke execute on function public.push_chat_staff(uuid) from public, anon, authenticated;
grant execute on function public.push_chat_staff(uuid) to service_role;

-- ===== update 2026-12-13l (round 16): a student's mobile number only has to be unique among real students =====
-- Before: one rule said a phone number may appear only once in ALL profiles (team and test accounts included),
-- so a new student whose number was also saved on a team or test account could never sign up.
-- After: the number must be unique among real (non-test) student accounts only.
-- Safe to run more than once.

-- 1) drop the old "unique across everyone" rule on profiles.phone (whatever its name)
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
    where con.conrelid = 'public.profiles'::regclass and con.contype = 'u'
      and a.attname = 'phone' and array_length(con.conkey, 1) = 1
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;

-- 2) the new rule: unique among real student accounts (skipped with a notice if two students already share a number)
do $$
begin
  if exists (
    select phone from public.profiles
    where role = 'student' and not coalesce(is_test, false) and phone is not null
    group by phone having count(*) > 1
  ) then
    raise notice 'Two real student accounts share a phone number; the student-only rule was not added.';
  else
    create unique index if not exists profiles_student_phone on public.profiles (phone)
      where role = 'student' and not is_test and phone is not null;
  end if;
end $$;

-- 3) keep sign-in by phone quick
create index if not exists profiles_phone_idx on public.profiles (phone);

-- ===== update 2026-12-13m (round 17): print requests per PDF file (admin only), science assistant uploads with a bonus =====
-- ===== update 2026-12-13m (round 17): print requests per PDF file, decided by the admin only =====
-- Before: a student asked once per course, and the admin or the admin assistant approved the whole course.
-- After: a student asks for one PDF file; only the admin approves or declines it, and approval opens printing
-- for that file only. Older whole-course approvals keep working until the admin takes them back.
-- Safe to run more than once.

alter table public.print_requests add column if not exists file_kind text;
alter table public.print_requests add column if not exists file_id uuid;
alter table public.print_requests add column if not exists file_title text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.print_requests'::regclass and conname = 'print_requests_file_kind') then
    alter table public.print_requests add constraint print_requests_file_kind
      check (file_kind is null or file_kind in ('lesson-pdf','lesson-sol','review','material','item'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.print_requests'::regclass and conname = 'print_requests_file_both') then
    alter table public.print_requests add constraint print_requests_file_both
      check ((file_kind is null) = (file_id is null));
  end if;
end $$;

-- the old "one request per student per course" rule becomes: one per course for old rows, one per file for new rows
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.print_requests'::regclass and contype = 'u' loop
    execute format('alter table public.print_requests drop constraint %I', c.conname);
  end loop;
end $$;
create unique index if not exists print_requests_one_course on public.print_requests (student_id, subject_id) where file_id is null;
create unique index if not exists print_requests_one_file on public.print_requests (student_id, file_kind, file_id) where file_id is not null;

-- only the student himself and the admin can see requests
drop policy if exists pr_read on public.print_requests;
create policy pr_read on public.print_requests for select to authenticated
  using (student_id = auth.uid() or public.is_admin());

-- older code path (whole course), kept working with the new indexes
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
    set status = 'pending', created_at = now(), decided_by = null, decided_at = null
    where public.print_requests.status = 'rejected';
  select status into st from public.print_requests where student_id = auth.uid() and subject_id = p_subject and file_id is null;
  return st;
end $$;

-- the student asks to print one PDF file (again after a decline). The site checks first that he may open this file.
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
    set status = 'pending', created_at = now(), decided_by = null, decided_at = null, file_title = excluded.file_title
    where public.print_requests.status = 'rejected';
  select status into st from public.print_requests where student_id = auth.uid() and file_kind = p_kind and file_id = p_file;
  return st;
end $$;

-- only the admin approves, declines, or takes printing back
create or replace function public.decide_print(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_to not in ('approved','rejected') then raise exception 'bad value'; end if;
  update public.print_requests set status = p_to, decided_by = auth.uid(), decided_at = now() where id = p_id;
end $$;

revoke all on function public.request_print_file(uuid, text, uuid, text) from public, anon;
grant execute on function public.request_print_file(uuid, text, uuid, text) to authenticated;

-- ===== science assistant uploads, each one reviewed by the admin, who writes a bonus (or none) =====
-- When the admin switches it on, a science assistant (role "assistant", never the admin assistant) adds a
-- lecture PDF, a solution PDF or a section/homework solution video to a lecture in his courses. Each new link is
-- saved as one item for the admin to review. The admin writes any bonus he thinks it is worth (or none); a bonus
-- goes into the assistant's pay as a "bonus" line, and the assistant sees what was written for that upload.
create table if not exists public.assistant_uploads (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  field text not null check (field in ('pdf','video','solpdf')),
  url text not null check (char_length(url) <= 500),
  status text not null default 'waiting' check (status in ('waiting','rewarded','no_bonus')),
  bonus numeric(10,2) not null default 0 check (bonus >= 0 and bonus <= 100000),
  note text check (note is null or char_length(note) <= 300),
  ledger_id uuid references public.pay_ledger(id) on delete set null,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists assistant_uploads_status on public.assistant_uploads (status, created_at);
create index if not exists assistant_uploads_staff on public.assistant_uploads (staff_id, created_at desc);
alter table public.assistant_uploads enable row level security;
drop policy if exists au_read on public.assistant_uploads;
create policy au_read on public.assistant_uploads for select to authenticated
  using (staff_id = auth.uid() or public.is_admin());
revoke all on public.assistant_uploads from anon;
grant select on public.assistant_uploads to authenticated;
grant all on public.assistant_uploads to service_role;

-- lecture PDF, solution PDF (both need the PDF switch) or solution video (video switch); a science assistant's
-- new link is also written down for the admin's review
create or replace function public.set_lesson_link(p_lesson uuid, p_field text, p_url text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid; u text := nullif(btrim(coalesce(p_url, '')), ''); old_u text;
begin
  select subject_id into sid from public.lessons where id = p_lesson;
  if sid is null then raise exception 'not found'; end if;
  if p_field not in ('pdf','video','solpdf') then raise exception 'not allowed'; end if;
  if not public.staff_can(case when p_field = 'video' then 'video' else 'pdf' end, sid) then raise exception 'not allowed'; end if;
  if u is not null and (u !~ '^https://' or char_length(u) > 500) then raise exception 'bad link'; end if;
  insert into public.lesson_videos (lesson_id) values (p_lesson) on conflict (lesson_id) do nothing;
  select case p_field when 'pdf' then pdf_url when 'video' then solution_url else solution_pdf_url end
    into old_u from public.lesson_videos where lesson_id = p_lesson;
  if p_field = 'pdf' then update public.lesson_videos set pdf_url = u where lesson_id = p_lesson;
  elsif p_field = 'video' then update public.lesson_videos set solution_url = u where lesson_id = p_lesson;
  else update public.lesson_videos set solution_pdf_url = u where lesson_id = p_lesson; end if;
  if u is not null and u is distinct from old_u
     and (select role from public.profiles where id = auth.uid()) = 'assistant' then
    update public.assistant_uploads set url = u, created_at = now()
      where staff_id = auth.uid() and lesson_id = p_lesson and field = p_field and status = 'waiting';
    if not found then
      insert into public.assistant_uploads (staff_id, lesson_id, subject_id, field, url)
        values (auth.uid(), p_lesson, sid, p_field, u);
    end if;
  end if;
end $$;

-- the admin writes a bonus (any amount, 0 = no bonus) for one upload, once
create or replace function public.reward_upload(p_id uuid, p_amount numeric, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; lid uuid; what text; amt numeric := coalesce(p_amount, 0);
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if amt < 0 or amt > 100000 then raise exception 'bad amount'; end if;
  select a.*, l.title as lesson_title into r from public.assistant_uploads a join public.lessons l on l.id = a.lesson_id
    where a.id = p_id for update of a;
  if not found then raise exception 'not found'; end if;
  if r.status <> 'waiting' then raise exception 'already decided'; end if;
  what := case r.field when 'pdf' then 'Lecture PDF' when 'solpdf' then 'Solution PDF' else 'Solution video' end;
  if amt > 0 then
    insert into public.pay_ledger (staff_id, kind, amount, note)
      values (r.staff_id, 'bonus', amt, left('Bonus · ' || what || ' · ' || coalesce(r.lesson_title, ''), 300))
      returning id into lid;
  end if;
  update public.assistant_uploads
    set status = case when amt > 0 then 'rewarded' else 'no_bonus' end, bonus = amt,
        note = nullif(left(btrim(coalesce(p_note, '')), 300), ''), ledger_id = lid,
        decided_by = auth.uid(), decided_at = now()
    where id = p_id;
end $$;

revoke all on function public.set_lesson_link(uuid, text, text) from public, anon;
grant execute on function public.set_lesson_link(uuid, text, text) to authenticated, service_role;
revoke all on function public.reward_upload(uuid, numeric, text) from public, anon;
grant execute on function public.reward_upload(uuid, numeric, text) to authenticated, service_role;

-- ===== update 2026-12-13n (round 18) =====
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

-- ===== update 2026-12-13o (round 19) =====
-- BoUdy Academy, update 13o (round 19). Safe to run more than once. Run after 13n.
-- 1) Academy messages: choose who gets them (everyone, students only, assistants only, teachers only,
--    one named person, or picked students). Nobody can reply to them.
--    A message can delete itself 24 hours after the person opens it (on by default for "everyone").
-- 2) Access requests: a student taps "Request access" on a locked course, lecture or review;
--    the admin, the admin team and the course's teacher see it, contact the student and approve or decline.

-- ===== 1) academy messages =====
alter table public.academy_messages add column if not exists target text not null default 'picked';
alter table public.academy_messages add column if not exists vanish boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'academy_messages_target_chk') then
    alter table public.academy_messages add constraint academy_messages_target_chk
      check (target in ('picked','all','students','assistants','teachers','person'));
  end if;
end $$;
create index if not exists academy_inbox_read on public.academy_inbox (read_at) where read_at is not null;

-- a person's own copy disappears 24 hours after they opened it, when the message was sent that way
create or replace function public.academy_vanish(p_message uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select vanish from public.academy_messages where id = p_message), false)
$$;
drop policy if exists ai_read on public.academy_inbox;
create policy ai_read on public.academy_inbox for select to authenticated using (
  public.is_admin() or public.is_manager()
  or (student_id = auth.uid() and public.me_active()
      and (read_at is null or read_at > now() - interval '24 hours'
           or not public.academy_vanish(message_id))));
drop policy if exists am_read on public.academy_messages;
create policy am_read on public.academy_messages for select to authenticated using (
  public.is_admin() or public.is_manager()
  or (public.me_active() and exists (select 1 from public.academy_inbox i where i.message_id = academy_messages.id
      and i.student_id = auth.uid() and (i.read_at is null or i.read_at > now() - interval '24 hours' or not academy_messages.vanish))));

-- the signed-in person's own messages from the academy (students and team alike)
create or replace function public.my_academy_messages() returns table (id uuid, body text, created_at timestamptz, read_at timestamptz, vanish boolean)
language sql stable security definer set search_path = public as $$
  select m.id, m.body, m.created_at, i.read_at, m.vanish
  from public.academy_inbox i join public.academy_messages m on m.id = i.message_id
  where i.student_id = auth.uid() and public.me_active()
    and (i.read_at is null or i.read_at > now() - interval '24 hours' or not m.vanish)
  order by m.created_at desc
  limit 300
$$;

-- remove copies whose 24 hours after reading have passed (runs whenever someone opens their messages)
create or replace function public.read_academy_messages() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.academy_inbox set read_at = now() where student_id = auth.uid() and read_at is null;
  delete from public.academy_inbox i using public.academy_messages m
    where m.id = i.message_id and m.vanish and i.read_at < now() - interval '24 hours';
end $$;

-- send: p_target = picked (p_students) | all | students | assistants | teachers | person (p_person)
-- returns { id, n }. The sender never receives their own message.
create or replace function public.send_academy_message2(p_body text, p_target text, p_person uuid, p_students uuid[], p_audience text, p_vanish boolean)
returns json language plpgsql security definer set search_path = public as $$
declare mid uuid; n int;
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  if p_body is null or char_length(btrim(p_body)) = 0 then raise exception 'empty message'; end if;
  if char_length(btrim(p_body)) > 2000 then raise exception 'message too long'; end if;
  if p_target is null or p_target not in ('picked','all','students','assistants','teachers','person') then raise exception 'bad target'; end if;
  if p_target = 'picked' and (p_students is null or cardinality(p_students) = 0) then raise exception 'no students'; end if;
  if p_target = 'picked' and cardinality(p_students) > 20000 then raise exception 'too many students'; end if;
  if p_target = 'person' and p_person is null then raise exception 'no person'; end if;
  insert into public.academy_messages (sender_id, body, audience, target, vanish)
    values (auth.uid(), btrim(p_body), left(coalesce(p_audience, ''), 300), p_target, coalesce(p_vanish, p_target = 'all'))
    returning id into mid;
  insert into public.academy_inbox (message_id, student_id)
    select mid, p.id from public.profiles p
    where p.id <> auth.uid() and not p.blocked and p.removed_at is null
      and (
        (p_target = 'picked' and p.role = 'student' and p.id = any(p_students))
        or (p_target = 'all' and not p.is_test and p.role in ('student','teacher','assistant','manager','admin')
            and (p.role <> 'student' or p.approval = 'approved'))
        or (p_target = 'students' and not p.is_test and p.role = 'student' and p.approval = 'approved')
        or (p_target = 'assistants' and not p.is_test and p.role in ('assistant','manager'))
        or (p_target = 'teachers' and not p.is_test and p.role = 'teacher')
        or (p_target = 'person' and p.id = p_person and p.role in ('student','teacher','assistant','manager','admin')))
    on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'no one to send to'; end if;
  return json_build_object('id', mid, 'n', n);
end $$;

-- the people who got a message (for the phone notification; server only)
create or replace function public.academy_message_people(p_message uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select student_id from public.academy_inbox where message_id = p_message
$$;

revoke execute on function public.my_academy_messages() from public, anon;
revoke execute on function public.academy_vanish(uuid) from public, anon;
grant execute on function public.academy_vanish(uuid) to authenticated;
revoke execute on function public.send_academy_message2(text, text, uuid, uuid[], text, boolean) from public, anon;
revoke execute on function public.academy_message_people(uuid) from public, anon, authenticated;
grant execute on function public.my_academy_messages() to authenticated;
grant execute on function public.read_academy_messages() to authenticated;
grant execute on function public.send_academy_message2(text, text, uuid, uuid[], text, boolean) to authenticated;
grant execute on function public.academy_message_people(uuid) to service_role;

-- ===== 2) access requests =====
create table if not exists public.access_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  review_id uuid references public.reviews(id) on delete cascade,
  status text not null default 'new' check (status in ('new','contacted','approved','declined')),
  note text check (note is null or char_length(note) <= 1000),
  contacted_by uuid references public.profiles(id) on delete set null,
  contacted_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint access_requests_one_item check (lesson_id is null or review_id is null)
);
create unique index if not exists access_requests_open on public.access_requests
  (student_id, subject_id, coalesce(lesson_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(review_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status in ('new','contacted');
create index if not exists access_requests_list on public.access_requests (status, created_at desc);
create index if not exists access_requests_subject on public.access_requests (subject_id);
create index if not exists access_requests_student on public.access_requests (student_id);
alter table public.access_requests enable row level security;
drop policy if exists arq_read on public.access_requests;
create policy arq_read on public.access_requests for select to authenticated using (
  student_id = auth.uid() or public.is_admin() or public.is_manager() or public.owns_subject(subject_id));
-- no direct writes: only through the functions below
revoke all on public.access_requests from anon;
grant select on public.access_requests to authenticated;
grant all on public.access_requests to service_role;

-- a student asks to open a course, a lecture or a review; asking twice returns the same open request
create or replace function public.request_access(p_subject uuid, p_lesson uuid default null, p_review uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid; r text;
begin
  select role into r from public.profiles where id = auth.uid();
  if r is distinct from 'student' or not public.me_active() then raise exception 'not allowed'; end if;
  if p_lesson is not null and p_review is not null then raise exception 'one item only'; end if;
  if not exists (select 1 from public.subjects where id = p_subject and published) then raise exception 'no such course'; end if;
  if p_lesson is not null and not exists (select 1 from public.lessons where id = p_lesson and subject_id = p_subject) then raise exception 'no such lecture'; end if;
  if p_review is not null and not exists (select 1 from public.reviews where id = p_review and subject_id = p_subject) then raise exception 'no such review'; end if;
  select id into rid from public.access_requests
    where student_id = auth.uid() and subject_id = p_subject and status in ('new','contacted')
      and lesson_id is not distinct from p_lesson and review_id is not distinct from p_review
    limit 1;
  if rid is not null then return rid; end if;
  if (select count(*) from public.access_requests where student_id = auth.uid() and created_at > now() - interval '1 day') >= 40 then
    raise exception 'too many requests';
  end if;
  insert into public.access_requests (student_id, subject_id, lesson_id, review_id)
    values (auth.uid(), p_subject, p_lesson, p_review) returning id into rid;
  return rid;
end $$;

-- contacted / approved / declined / back to new.
-- contacted, note, new: admin, admin team, or the course's teacher. approved / declined: admin or the course's teacher.
-- Approving opens what was asked for: the course (entry), the lecture (with the course entry) or the review.
create or replace function public.set_access_request(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare q record; sv text;
begin
  select * into q from public.access_requests where id = p_id;
  if q is null then raise exception 'not found'; end if;
  if p_status not in ('new','contacted','approved','declined') then raise exception 'bad status'; end if;
  if p_status in ('approved','declined') then
    if not (public.is_admin() or public.owns_subject(q.subject_id)) then raise exception 'not allowed'; end if;
  else
    if not (public.is_admin() or public.is_manager() or public.owns_subject(q.subject_id)) then raise exception 'not allowed'; end if;
  end if;
  if p_status = 'approved' then
    select state into sv from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id is null;
    if sv is null or sv = 'locked' then
      delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id is null;
      insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, null, 'open');
    end if;
    if q.lesson_id is not null then
      delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id = q.lesson_id;
      insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, q.lesson_id, 'open');
    end if;
    if q.review_id is not null then
      insert into public.review_access (student_id, review_id, state) values (q.student_id, q.review_id, 'open')
        on conflict (student_id, review_id) do update set state = 'open';
    end if;
  end if;
  update public.access_requests set
    status = p_status,
    note = case when p_note is null then note else nullif(left(btrim(p_note), 1000), '') end,
    contacted_by = case when p_status = 'contacted' then auth.uid() when p_status = 'new' then null else contacted_by end,
    contacted_at = case when p_status = 'contacted' then now() when p_status = 'new' then null else contacted_at end,
    decided_by = case when p_status in ('approved','declined') then auth.uid() else null end,
    decided_at = case when p_status in ('approved','declined') then now() else null end
  where id = p_id;
end $$;

-- who hears about a new request: the admin, the admin team, and the course's teachers (server only)
create or replace function public.access_request_staff(p_id uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p, public.access_requests q
  where q.id = p_id and not p.blocked and p.removed_at is null
    and (p.role in ('admin','manager') or (p.role = 'teacher' and public.staff_has_subject(p.id, q.subject_id)))
$$;

-- open requests waiting for this team member (for the counter)
create or replace function public.my_access_requests_waiting() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.access_requests q
  where q.status = 'new' and (public.is_admin() or public.is_manager() or public.owns_subject(q.subject_id))
$$;

revoke execute on function public.request_access(uuid, uuid, uuid) from public, anon;
revoke execute on function public.set_access_request(uuid, text, text) from public, anon;
revoke execute on function public.access_request_staff(uuid) from public, anon, authenticated;
revoke execute on function public.my_access_requests_waiting() from public, anon;
grant execute on function public.request_access(uuid, uuid, uuid) to authenticated;
grant execute on function public.set_access_request(uuid, text, text) to authenticated;
grant execute on function public.access_request_staff(uuid) to service_role;
grant execute on function public.my_access_requests_waiting() to authenticated;


-- ===== update 2026-12-14p (round 20) =====
-- BoUdy Academy, update 14p (round 20). Safe to run more than once. Run after 13o.
-- 1) Faculties (CS, Engineering, Science...): a university student sees only the courses of their faculty;
--    the admin adds faculties, and they show in the sign-up form. Current university courses become Engineering.
-- 2) Co-admin: the owner can make a trusted team member an administrator. Nobody but the owner can make
--    or remove an administrator, and nobody can change or suspend the owner.
-- 3) Tasks: the admin gives a task to one team member (link, file or nothing to hand in, optional lecture,
--    optional date range). Only that person sees it. "Done" checks the hand-in, records on time or late and adds
--    the task's amount to their balance. The admin accepts it or sends it back.
--    The admin assistant approves new sign-ups only while a "follow sign-ups" task is running.
-- 4) Promo codes: shown to chosen people or to N random students when they sign up; the student enters the
--    code and gets the discount on the course.
-- 5) Fun learning: activities and games per lesson (before, during the video, after), interactive labs,
--    points, streaks, weekly ranking, badges, and a prize shop per teacher.

-- ===================================================================================
-- 1) faculties
-- ===================================================================================
create table if not exists public.faculties (
  key text primary key check (key ~ '^[a-z0-9_]{2,20}$'),
  name_en text not null check (char_length(btrim(name_en)) between 1 and 60),
  name_ar text not null check (char_length(btrim(name_ar)) between 1 and 60),
  position int not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.faculties (key, name_en, name_ar, position) values
  ('eng', 'Engineering', 'الهندسة', 1),
  ('cs', 'Computer Science', 'حاسبات ومعلومات', 2),
  ('science', 'Science', 'العلوم', 3)
on conflict (key) do nothing;
alter table public.faculties enable row level security;
drop policy if exists fac_read on public.faculties;
create policy fac_read on public.faculties for select to anon, authenticated using (true);
drop policy if exists fac_write on public.faculties;
create policy fac_write on public.faculties for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.faculties to anon, authenticated;
grant insert, update, delete on public.faculties to authenticated;
grant all on public.faculties to service_role;

-- the fixed list (cs, science, eng) becomes the faculties table
alter table public.profiles drop constraint if exists profiles_faculty_check;
alter table public.subjects drop constraint if exists subjects_faculty_check;
update public.profiles set faculty = null where faculty is not null and faculty not in (select key from public.faculties);
update public.subjects set faculty = null where faculty is not null and faculty not in (select key from public.faculties);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_faculty_fk') then
    alter table public.profiles add constraint profiles_faculty_fk foreign key (faculty) references public.faculties(key) on update cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'subjects_faculty_fk') then
    alter table public.subjects add constraint subjects_faculty_fk foreign key (faculty) references public.faculties(key) on update cascade;
  end if;
end $$;
-- every university course that is open to all faculties today is an Engineering course (once only)
do $$ begin
  if not exists (select 1 from public.faculties where key = 'eng' and created_at < now() - interval '1 minute') then
    update public.subjects s set faculty = 'eng'
      from public.universities u where u.id = s.university_id and u.kind = 'uni' and s.faculty is null;
  end if;
end $$;

-- a new account keeps what the sign-up form sent; any faculty in the table is accepted
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uni uuid;
  uk text;
  gp text := nullif(btrim(m->>'guardian_phone'), '');
  fac text := nullif(m->>'faculty', '');
  yr text := nullif(m->>'study_year', '');
  rc text := upper(nullif(btrim(m->>'ref_code'), ''));
begin
  begin uni := nullif(m->>'university_id','')::uuid; exception when others then uni := null; end;
  select kind into uk from public.universities where id = uni;
  if uk is null then uni := null; end if;
  if gp is not null and gp !~ '^01[0125][0-9]{8}$' then gp := null; end if;
  if fac is not null and (uk is distinct from 'uni' or not exists (select 1 from public.faculties f where f.key = fac and f.active)) then fac := null; end if;
  if yr is not null and not (
       (uk = 'school' and yr in ('sec1','sec2','sec3'))
    or (uk = 'prep' and yr = 'prep3')
    or (uk = 'uni' and (yr in ('1','2','3','4') or (yr = 'p' and fac = 'eng')))) then yr := null; end if;
  if uk = 'prep' then yr := 'prep3'; end if;
  if rc is not null and rc !~ '^[A-Z0-9]{3,16}$' then rc := null; end if;
  insert into public.profiles (id, full_name, phone, email, role, university_id, guardian_name, guardian_phone, city, school_name, grade, lang,
                               faculty, study_year, approval, ref_code)
  values (new.id,
          left(coalesce(m->>'full_name',''), 80),
          nullif(m->>'phone',''),
          lower(new.email),
          'student',
          uni,
          nullif(left(btrim(coalesce(m->>'guardian_name','')), 80), ''),
          gp,
          nullif(left(btrim(coalesce(m->>'city','')), 60), ''),
          nullif(left(btrim(coalesce(m->>'school_name','')), 120), ''),
          nullif(left(btrim(coalesce(m->>'grade','')), 40), ''),
          case when m->>'lang' = 'ar' then 'ar' else 'en' end,
          fac, yr,
          case when uk in ('school','prep') then 'pending' else 'approved' end,
          rc);
  return new;
end $$;

-- ===================================================================================
-- 2) co-admin: the owner and the administrators they choose
-- ===================================================================================
alter table public.profiles add column if not exists is_owner boolean not null default false;
-- the academy's owner = today's administrator account(s), set once
do $$ begin
  if not exists (select 1 from public.profiles where is_owner) then
    update public.profiles set is_owner = true where role = 'admin' and not coalesce(is_test, false);
  end if;
end $$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' and is_owner and not blocked from public.profiles where id = auth.uid()), false)
$$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated, service_role;

-- ===================================================================================
-- 3) tasks
-- ===================================================================================
create table if not exists public.staff_tasks (
  id uuid primary key default gen_random_uuid(),
  assignee uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  details text check (details is null or char_length(details) <= 2000),
  proof text not null default 'link' check (proof in ('link','file','none')),
  lesson_id uuid references public.lessons(id) on delete set null,
  lesson_field text check (lesson_field is null or lesson_field in ('pdf','video','solpdf')),
  grant_kind text check (grant_kind is null or grant_kind in ('signups')),
  starts_at timestamptz not null default now(),
  due_at timestamptz,
  amount numeric(10,2) not null default 0 check (amount >= 0 and amount <= 100000),
  status text not null default 'open' check (status in ('open','done','approved','returned')),
  proof_url text check (proof_url is null or char_length(proof_url) <= 500),
  proof_path text check (proof_path is null or char_length(proof_path) <= 300),
  proof_name text check (proof_name is null or char_length(proof_name) <= 200),
  done_at timestamptz,
  late boolean,
  review_note text check (review_note is null or char_length(review_note) <= 500),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  ledger_id uuid,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (due_at is null or due_at > starts_at),
  check (lesson_field is null or lesson_id is not null)
);
create index if not exists staff_tasks_assignee on public.staff_tasks (assignee, status, created_at desc);
create index if not exists staff_tasks_status on public.staff_tasks (status, created_at desc);
alter table public.pay_ledger add column if not exists task_id uuid references public.staff_tasks(id) on delete set null;

-- the amount of a finished task can't change (it is already in the person's balance)
create or replace function public.staff_tasks_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.status in ('done','approved') and new.amount is distinct from old.amount then
    raise exception 'finished task';
  end if;
  if tg_op = 'UPDATE' and old.status in ('done','approved') and new.status = old.status
     and (new.assignee is distinct from old.assignee or new.proof is distinct from old.proof) then
    raise exception 'finished task';
  end if;
  if tg_op = 'INSERT' and not exists (select 1 from public.profiles p where p.id = new.assignee
       and p.role in ('teacher','assistant','manager','admin') and not p.blocked and p.removed_at is null) then
    raise exception 'not a team member';
  end if;
  return new;
end $$;
drop trigger if exists staff_tasks_guard on public.staff_tasks;
create trigger staff_tasks_guard before insert or update on public.staff_tasks
  for each row execute function public.staff_tasks_guard();

alter table public.staff_tasks enable row level security;
drop policy if exists st_admin on public.staff_tasks;
create policy st_admin on public.staff_tasks for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.staff_tasks from anon;
grant select, insert, update, delete on public.staff_tasks to authenticated;
grant all on public.staff_tasks to service_role;

-- the signed-in person's own tasks; the amount shows only once the task is done
create or replace function public.my_tasks()
returns table (id uuid, title text, details text, proof text, lesson_id uuid, lesson_field text, lesson_title text,
  subject_name text, grant_kind text, starts_at timestamptz, due_at timestamptz, amount numeric, status text,
  proof_url text, proof_name text, has_file boolean, done_at timestamptz, late boolean, review_note text,
  reviewed_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.title, t.details, t.proof, t.lesson_id, t.lesson_field, l.title, s.name, t.grant_kind, t.starts_at, t.due_at,
    case when t.status in ('done','approved') then t.amount else null end, t.status,
    t.proof_url, t.proof_name, t.proof_path is not null, t.done_at, t.late, t.review_note, t.reviewed_at, t.created_at
  from public.staff_tasks t
  left join public.lessons l on l.id = t.lesson_id
  left join public.subjects s on s.id = l.subject_id
  where t.assignee = auth.uid()
  order by t.created_at desc
  limit 300
$$;

-- an open task of the signed-in person, by the folder name of an uploaded file
create or replace function public.my_open_task_folder(p_folder text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_folder ~ '^[0-9a-f-]{36}$' then exists (
    select 1 from public.staff_tasks t where t.id = p_folder::uuid and t.assignee = auth.uid()
      and t.status in ('open','returned') and t.proof = 'file') else false end
$$;

-- is a "follow sign-ups" task of the signed-in person running right now?
create or replace function public.task_grant_active(p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff_tasks t join public.profiles p on p.id = t.assignee
    where t.assignee = auth.uid() and not p.blocked and t.grant_kind = p_kind and t.status in ('open','returned')
      and now() >= t.starts_at and (t.due_at is null or now() <= t.due_at))
$$;

-- "Done": the hand-in is checked, the lecture link (if any) is saved, on time / late is recorded,
-- and the amount goes into the person's balance
create or replace function public.task_done(p_id uuid, p_url text, p_path text, p_name text) returns numeric
language plpgsql security definer set search_path = public as $$
declare r record; u text := nullif(btrim(coalesce(p_url, '')), ''); fp text := nullif(btrim(coalesce(p_path, '')), ''); lid uuid;
begin
  select * into r from public.staff_tasks where id = p_id for update;
  if not found or r.assignee is distinct from auth.uid() then raise exception 'not found'; end if;
  if coalesce((select blocked from public.profiles where id = auth.uid()), true) then raise exception 'not allowed'; end if;
  if r.status not in ('open','returned') then raise exception 'already done'; end if;
  if r.proof = 'link' then
    if u is null or u !~ '^https://[^[:space:]]+$' or char_length(u) > 500 then raise exception 'bad link'; end if;
  else
    u := null;
  end if;
  if r.proof = 'file' then
    if fp is null or fp not like (p_id::text || '/%') or fp like '%..%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'task-files' and o.name = fp) then
      raise exception 'no file';
    end if;
  else
    fp := null;
  end if;
  if r.lesson_id is not null and r.lesson_field is not null and u is not null then
    insert into public.lesson_videos (lesson_id) values (r.lesson_id) on conflict (lesson_id) do nothing;
    if r.lesson_field = 'pdf' then update public.lesson_videos set pdf_url = u where lesson_id = r.lesson_id;
    elsif r.lesson_field = 'video' then update public.lesson_videos set solution_url = u where lesson_id = r.lesson_id;
    else update public.lesson_videos set solution_pdf_url = u where lesson_id = r.lesson_id; end if;
  end if;
  if r.amount > 0 then
    insert into public.pay_ledger (staff_id, kind, amount, note, task_id, created_by)
      values (r.assignee, 'bonus', r.amount, left('Task · ' || r.title, 300), r.id, null)
      returning id into lid;
  end if;
  update public.staff_tasks set status = 'done', proof_url = u, proof_path = fp,
    proof_name = nullif(left(btrim(coalesce(p_name, '')), 200), ''), done_at = now(),
    late = (r.due_at is not null and now() > r.due_at), ledger_id = lid
    where id = p_id;
  return r.amount;
end $$;

-- the admin accepts a finished task, or sends it back (its amount is taken back off the balance)
create or replace function public.task_review(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; paid boolean; n text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into r from public.staff_tasks where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if r.status not in ('done','approved') then raise exception 'not done'; end if;
  if p_ok then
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

revoke all on function public.my_tasks() from public, anon;
revoke all on function public.my_open_task_folder(text) from public, anon;
revoke all on function public.task_grant_active(text) from public, anon;
revoke all on function public.task_done(uuid, text, text, text) from public, anon;
revoke all on function public.task_review(uuid, boolean, text) from public, anon;
grant execute on function public.my_tasks() to authenticated, service_role;
grant execute on function public.my_open_task_folder(text) to authenticated, service_role;
grant execute on function public.task_grant_active(text) to authenticated, service_role;
grant execute on function public.task_done(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.task_review(uuid, boolean, text) to authenticated, service_role;

-- files handed in for tasks: private; the person uploads into the task's own folder while it is open
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-files', 'task-files', false, 26214400,
  array['application/pdf','image/jpeg','image/png','image/webp','application/zip','application/x-zip-compressed',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists task_files_ins on storage.objects;
create policy task_files_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'task-files' and public.my_open_task_folder((storage.foldername(name))[1]));

-- sign-ups: the admin, or the admin assistant while a "follow sign-ups" task is running
create or replace function public.decide_signup(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or (public.is_manager() and public.task_grant_active('signups'))) then raise exception 'not allowed'; end if;
  if p_to not in ('approved','rejected') then raise exception 'bad value'; end if;
  update public.profiles set approval = p_to where id = p_id and role = 'student';
end $$;
revoke all on function public.decide_signup(uuid, text) from public, anon;
grant execute on function public.decide_signup(uuid, text) to authenticated;

-- profile protection: as before, plus the owner and the sign-ups task
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare ok_kind text; nk_kind text;
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone and old.phone is not null then raise exception 'not allowed'; end if;
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
    if new.staff_track is distinct from old.staff_track then raise exception 'not allowed'; end if;
    if new.student_code is distinct from old.student_code then raise exception 'not allowed'; end if;
    if new.max_devices is distinct from old.max_devices then raise exception 'not allowed'; end if;
    if new.is_test is distinct from old.is_test or new.test_owner is distinct from old.test_owner then raise exception 'not allowed'; end if;
    -- the admin assistant may approve or decline a waiting student while a "follow sign-ups" task is running
    if (new.approval is distinct from old.approval
        and not (public.is_manager() and old.role = 'student' and public.task_grant_active('signups')))
       or new.ref_code is distinct from old.ref_code then raise exception 'not allowed'; end if;
    -- the welcome card with the student code: a student may only mark it as seen, never bring it back
    if new.code_seen is distinct from old.code_seen and not new.code_seen then raise exception 'not allowed'; end if;
    if new.removed_at is distinct from old.removed_at or new.removed_was_blocked is distinct from old.removed_was_blocked then raise exception 'not allowed'; end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and (new.avatar_path not like (new.id::text || '/%') or new.avatar_path like '%..%') then
      raise exception 'not allowed';
    end if;
    -- moving to another track: a university student only to another university; high school and prep stay where the admin approved them
    if new.university_id is distinct from old.university_id and old.university_id is not null then
      select kind into ok_kind from public.universities where id = old.university_id;
      select kind into nk_kind from public.universities where id = new.university_id;
      if not (ok_kind = 'uni' and nk_kind = 'uni') then raise exception 'not allowed'; end if;
    end if;
    if new.faculty is distinct from old.faculty and new.faculty is not null
       and coalesce((select kind from public.universities where id = new.university_id), '') <> 'uni' then raise exception 'not allowed'; end if;
  end if;
  -- only the owner makes or removes an administrator, and nobody else changes the owner's account
  if auth.uid() is not null and not public.is_owner() then
    if new.is_owner is distinct from old.is_owner then raise exception 'not allowed'; end if;
    if (new.role = 'admin') is distinct from (old.role = 'admin') then raise exception 'not allowed'; end if;
    if old.is_owner and new.id <> auth.uid() and (new.blocked is distinct from old.blocked or new.role is distinct from old.role
       or new.email is distinct from old.email or new.removed_at is distinct from old.removed_at) then raise exception 'not allowed'; end if;
  end if;
  if new.student_code is null then new.student_code := coalesce(old.student_code, public.gen_student_code()); end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

-- ===================================================================================
-- 4) promo codes
-- ===================================================================================
create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{4,16}$'),
  subject_id uuid references public.subjects(id) on delete cascade,
  discount_kind text not null default 'percent' check (discount_kind in ('percent','amount')),
  discount numeric(10,2) not null check (discount > 0 and discount <= 100000),
  target text not null default 'random' check (target in ('people','random')),
  people text[] not null default '{}' check (cardinality(people) <= 500),
  random_left int not null default 0 check (random_left between 0 and 10000),
  chance int not null default 50 check (chance between 1 and 100),
  active boolean not null default true,
  expires_at timestamptz,
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (discount_kind <> 'percent' or discount <= 100)
);
create table if not exists public.promo_offers (
  promo_id uuid not null references public.promo_codes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  offered_at timestamptz not null default now(),
  redeemed_at timestamptz,
  primary key (promo_id, student_id)
);
create index if not exists promo_offers_student on public.promo_offers (student_id);
alter table public.promo_codes enable row level security;
alter table public.promo_offers enable row level security;
drop policy if exists pc_read on public.promo_codes;
create policy pc_read on public.promo_codes for select to authenticated using (public.is_admin() or public.is_manager());
drop policy if exists pc_write on public.promo_codes;
create policy pc_write on public.promo_codes for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists po_read on public.promo_offers;
create policy po_read on public.promo_offers for select to authenticated using (public.is_admin() or public.is_manager());
drop policy if exists po_write on public.promo_offers;
create policy po_write on public.promo_offers for delete to authenticated using (public.is_admin());
revoke all on public.promo_codes, public.promo_offers from anon;
grant select, insert, update, delete on public.promo_codes to authenticated;
grant select, delete on public.promo_offers to authenticated;
grant all on public.promo_codes, public.promo_offers to service_role;

-- a person on a promo's list, by email or mobile number
create or replace function public.promo_matches(p_people text[], p_email text, p_phone text) returns boolean
language sql immutable as $$
  select coalesce(lower(p_email) = any (select lower(x) from unnest(p_people) x), false)
      or coalesce(p_phone = any (p_people), false)
$$;

-- called by the server right after a sign-up: a promo for this new student (their own, or a random one)
create or replace function public.offer_promo(p_student uuid) returns text
language plpgsql security definer set search_path = public as $$
declare st record; pr record;
begin
  select id, email, phone, role, is_test into st from public.profiles where id = p_student;
  if not found or st.role <> 'student' then return null; end if;
  select * into pr from public.promo_codes c
    where c.active and (c.expires_at is null or c.expires_at > now()) and c.target = 'people'
      and public.promo_matches(c.people, st.email, st.phone)
      and not exists (select 1 from public.promo_offers o where o.promo_id = c.id and o.student_id = p_student)
    order by c.created_at desc limit 1;
  if not found then
    select * into pr from public.promo_codes c
      where c.active and (c.expires_at is null or c.expires_at > now()) and c.target = 'random' and c.random_left > 0
      order by random() limit 1 for update;
    if not found or random() * 100 >= pr.chance then return null; end if;
    if not coalesce(st.is_test, false) then
      update public.promo_codes set random_left = random_left - 1 where id = pr.id and random_left > 0;
      if not found then return null; end if;
    end if;
  end if;
  insert into public.promo_offers (promo_id, student_id) values (pr.id, p_student) on conflict do nothing;
  return pr.code;
end $$;

-- the admin added people to a promo: students already registered with those emails / numbers get it now
create or replace function public.promo_offer_existing(p_promo uuid) returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into c from public.promo_codes where id = p_promo;
  if not found or c.target <> 'people' then return 0; end if;
  insert into public.promo_offers (promo_id, student_id)
    select c.id, p.id from public.profiles p
    where p.role = 'student' and p.removed_at is null and public.promo_matches(c.people, p.email, p.phone)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- the student's own promos
create or replace function public.my_promos()
returns table (promo_id uuid, code text, subject_id uuid, subject_name text, discount_kind text, discount numeric,
  redeemed_at timestamptz, expires_at timestamptz, usable boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.code, c.subject_id, s.name, c.discount_kind, c.discount, o.redeemed_at, c.expires_at,
    c.active and (c.expires_at is null or c.expires_at > now())
  from public.promo_offers o join public.promo_codes c on c.id = o.promo_id
  left join public.subjects s on s.id = c.subject_id
  where o.student_id = auth.uid()
  order by o.offered_at desc
$$;

-- the student types the code they were shown
create or replace function public.redeem_promo(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; o record; k text := upper(btrim(coalesce(p_code, '')));
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then
    raise exception 'not allowed';
  end if;
  select * into c from public.promo_codes where code = k;
  if not found then return jsonb_build_object('ok', false, 'why', 'wrong'); end if;
  select * into o from public.promo_offers where promo_id = c.id and student_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'wrong'); end if;
  if not c.active or (c.expires_at is not null and c.expires_at <= now()) then return jsonb_build_object('ok', false, 'why', 'ended'); end if;
  if o.redeemed_at is null then
    update public.promo_offers set redeemed_at = now() where promo_id = c.id and student_id = auth.uid();
  end if;
  return jsonb_build_object('ok', true, 'code', c.code, 'kind', c.discount_kind, 'discount', c.discount,
    'subject', (select name from public.subjects where id = c.subject_id));
end $$;

revoke all on function public.offer_promo(uuid) from public, anon, authenticated;
grant execute on function public.offer_promo(uuid) to service_role;
revoke all on function public.promo_offer_existing(uuid) from public, anon;
grant execute on function public.promo_offer_existing(uuid) to authenticated, service_role;
revoke all on function public.my_promos() from public, anon;
grant execute on function public.my_promos() to authenticated, service_role;
revoke all on function public.redeem_promo(text) from public, anon;
grant execute on function public.redeem_promo(text) to authenticated, service_role;

-- ===================================================================================
-- 5) fun learning
-- ===================================================================================
alter table public.lessons add column if not exists fun_on boolean not null default true;
alter table public.universities add column if not exists fun_off boolean not null default false;

create table if not exists public.fun_settings (
  id boolean primary key default true check (id),
  show_names boolean not null default false,
  watch_points int not null default 5 check (watch_points between 0 and 1000),
  homework_points int not null default 10 check (homework_points between 0 and 1000)
);
insert into public.fun_settings (id) values (true) on conflict (id) do nothing;
alter table public.fun_settings enable row level security;
drop policy if exists fs_read on public.fun_settings;
create policy fs_read on public.fun_settings for select to authenticated using (true);
drop policy if exists fs_write on public.fun_settings;
create policy fs_write on public.fun_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, update on public.fun_settings to authenticated;
grant all on public.fun_settings to service_role;

create table if not exists public.fun_activities (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete cascade,
  kind text not null check (kind in ('quiz','truefalse','match','order','spell','lab')),
  place text not null default 'after' check (place in ('before','during','after')),
  at_sec int check (at_sec is null or at_sec between 0 and 36000),
  title text check (title is null or char_length(title) <= 160),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  points int not null default 10 check (points between 0 and 1000),
  live boolean not null default false,
  source text not null default 'teacher' check (source in ('teacher','ai')),
  position int not null default 0,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (place <> 'during' or at_sec is not null)
);
create index if not exists fun_activities_lesson on public.fun_activities (lesson_id, place, at_sec, position);

-- the course always follows the lesson
create or replace function public.fun_activity_subject() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.subject_id := (select subject_id from public.lessons where id = new.lesson_id);
  new.updated_at := now();
  if new.place <> 'during' then new.at_sec := null; end if;
  return new;
end $$;
drop trigger if exists fun_activity_subject on public.fun_activities;
create trigger fun_activity_subject before insert or update on public.fun_activities
  for each row execute function public.fun_activity_subject();

alter table public.fun_activities enable row level security;
drop policy if exists fa_staff on public.fun_activities;
create policy fa_staff on public.fun_activities for all to authenticated
  using (public.owns_subject(subject_id)) with check (public.owns_subject((select l.subject_id from public.lessons l where l.id = lesson_id)));
revoke all on public.fun_activities from anon;
grant select, insert, update, delete on public.fun_activities to authenticated;
grant all on public.fun_activities to service_role;

create table if not exists public.fun_attempts (
  activity_id uuid not null references public.fun_activities(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  correct boolean not null,
  points int not null default 0,
  answered_at timestamptz not null default now(),
  primary key (activity_id, student_id)
);
create index if not exists fun_attempts_student on public.fun_attempts (student_id);

-- every point a student wins or spends, one line each; points belong to the teacher of the course
create table if not exists public.fun_points (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  teacher_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('activity','watch','homework','redeem','refund')),
  amount int not null check (amount between -1000000 and 1000000),
  ref uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists fun_points_once on public.fun_points (student_id, kind, ref) where kind in ('activity','watch','homework');
create index if not exists fun_points_student on public.fun_points (student_id, created_at);
create index if not exists fun_points_subject on public.fun_points (subject_id, created_at);

create table if not exists public.fun_prizes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  details text check (details is null or char_length(details) <= 500),
  cost int not null check (cost between 1 and 1000000),
  stock int check (stock is null or stock between 0 and 100000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.fun_redeems (
  id uuid primary key default gen_random_uuid(),
  prize_id uuid references public.fun_prizes(id) on delete set null,
  prize_title text not null,
  teacher_id uuid references public.profiles(id) on delete set null,
  student_id uuid not null references public.profiles(id) on delete cascade,
  cost int not null,
  status text not null default 'waiting' check (status in ('waiting','approved','declined')),
  note text check (note is null or char_length(note) <= 300),
  points_id uuid,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null
);
create index if not exists fun_redeems_teacher on public.fun_redeems (teacher_id, status, created_at desc);
create index if not exists fun_redeems_student on public.fun_redeems (student_id, created_at desc);

alter table public.fun_attempts enable row level security;
alter table public.fun_points enable row level security;
alter table public.fun_prizes enable row level security;
alter table public.fun_redeems enable row level security;
drop policy if exists fat_read on public.fun_attempts;
create policy fat_read on public.fun_attempts for select to authenticated using (student_id = auth.uid() or public.is_admin());
drop policy if exists fp_read on public.fun_points;
create policy fp_read on public.fun_points for select to authenticated using (student_id = auth.uid() or public.is_admin());
drop policy if exists fz_read on public.fun_prizes;
create policy fz_read on public.fun_prizes for select to authenticated using (teacher_id = auth.uid() or public.is_admin());
drop policy if exists fz_write on public.fun_prizes;
create policy fz_write on public.fun_prizes for all to authenticated
  using ((teacher_id = auth.uid() and public.is_teacher()) or public.is_admin())
  with check ((teacher_id = auth.uid() and public.is_teacher()) or public.is_admin());
drop policy if exists fr_read on public.fun_redeems;
create policy fr_read on public.fun_redeems for select to authenticated using (student_id = auth.uid() or teacher_id = auth.uid() or public.is_admin());
revoke all on public.fun_attempts, public.fun_points, public.fun_prizes, public.fun_redeems from anon;
grant select on public.fun_attempts, public.fun_points, public.fun_redeems to authenticated;
grant select, insert, update, delete on public.fun_prizes to authenticated;
grant all on public.fun_attempts, public.fun_points, public.fun_prizes, public.fun_redeems to service_role;

-- are the activities of this lesson shown to students? (the teacher's switch per lesson, the admin's per track)
create or replace function public.fun_lesson_on(p_lesson uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select l.fun_on and not coalesce(u.fun_off, false)
    from public.lessons l join public.subjects s on s.id = l.subject_id left join public.universities u on u.id = s.university_id
    where l.id = p_lesson), false)
$$;

-- a stable shuffle (same order for the same activity, never sorted)
create or replace function public.fun_shuffle(p_items jsonb, p_seed text) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_agg(x.v order by md5(p_seed || x.i::text)), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as x(v, i)
$$;

-- what a student (or the course's teacher) sees of one activity: never the answer
create or replace function public.fun_public_data(p_kind text, p_data jsonb, p_seed text) returns jsonb
language sql immutable as $$
  select case p_kind
    when 'quiz' then jsonb_build_object('q', p_data->'q', 'options', p_data->'options')
    when 'truefalse' then jsonb_build_object('q', p_data->'q')
    when 'match' then jsonb_build_object(
      'lefts', (select coalesce(jsonb_agg(p->0 order by i), '[]'::jsonb) from jsonb_array_elements(coalesce(p_data->'pairs', '[]'::jsonb)) with ordinality as x(p, i)),
      'rights', public.fun_shuffle((select coalesce(jsonb_agg(p->1), '[]'::jsonb) from jsonb_array_elements(coalesce(p_data->'pairs', '[]'::jsonb)) as y(p)), p_seed))
    when 'order' then jsonb_build_object('hint', p_data->'hint',
      'words', public.fun_shuffle(to_jsonb(regexp_split_to_array(btrim(coalesce(p_data->>'sentence', '')), '\s+')), p_seed))
    when 'spell' then jsonb_build_object('hint', p_data->'hint', 'len', char_length(btrim(coalesce(p_data->>'word', ''))))
    when 'lab' then jsonb_build_object('lab', p_data->'lab', 'note', p_data->'note')
    else '{}'::jsonb end
$$;

create or replace function public.my_lesson_fun(p_lesson uuid)
returns table (id uuid, kind text, place text, at_sec int, title text, data jsonb, points int, done boolean, correct boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare staff boolean;
begin
  if auth.uid() is null then return; end if;
  staff := public.owns_subject((select subject_id from public.lessons where id = p_lesson));
  if not staff then
    if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then return; end if;
    if not public.can_view_lesson(auth.uid(), p_lesson) or not public.fun_lesson_on(p_lesson) then return; end if;
  end if;
  return query
  select a.id, a.kind, a.place, a.at_sec, a.title, public.fun_public_data(a.kind, a.data, a.id::text), a.points,
    t.activity_id is not null, t.correct
  from public.fun_activities a
  left join public.fun_attempts t on t.activity_id = a.id and t.student_id = auth.uid()
  where a.lesson_id = p_lesson and (a.live or staff)
  order by case a.place when 'before' then 0 when 'during' then 1 else 2 end, a.at_sec nulls first, a.position, a.created_at;
end $$;

-- the answer: checked here; the first try counts for points
create or replace function public.fun_answer(p_activity uuid, p_answer jsonb)
returns table (correct boolean, points int, solution jsonb, first boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare a record; ok boolean; sol jsonb; pts int := 0; fst boolean := false; tch uuid; norm text; want text;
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
    ok := (p_answer->>'pick') ~ '^\d+$' and (p_answer->>'pick')::int = (a.data->>'answer')::int;
    sol := jsonb_build_object('answer', (a.data->>'answer')::int);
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
end $$;

-- points for watching a lesson (first play) and for a homework hand-in (once per lesson)
create or replace function public.fun_watch_points() returns trigger
language plpgsql security definer set search_path = public as $$
declare w int; s record;
begin
  if new.plays > 0 and (tg_op = 'INSERT' or coalesce(old.plays, 0) = 0) and public.fun_lesson_on(new.lesson_id) then
    select watch_points into w from public.fun_settings where id;
    if coalesce(w, 0) > 0 then
      select sb.id, sb.teacher_id into s from public.lessons l join public.subjects sb on sb.id = l.subject_id where l.id = new.lesson_id;
      insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
        values (new.student_id, s.id, s.teacher_id, 'watch', w, new.lesson_id) on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists fun_watch_points on public.lesson_views;
create trigger fun_watch_points after insert or update of plays on public.lesson_views
  for each row execute function public.fun_watch_points();

create or replace function public.fun_homework_points() returns trigger
language plpgsql security definer set search_path = public as $$
declare w int;
begin
  if public.fun_lesson_on(new.lesson_id) then
    select homework_points into w from public.fun_settings where id;
    if coalesce(w, 0) > 0 then
      insert into public.fun_points (student_id, subject_id, teacher_id, kind, amount, ref)
        values (new.student_id, new.subject_id, (select teacher_id from public.subjects where id = new.subject_id), 'homework', w, new.lesson_id)
        on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists fun_homework_points on public.lesson_submissions;
create trigger fun_homework_points after insert on public.lesson_submissions
  for each row execute function public.fun_homework_points();

-- Saturday is the first day of the week (Cairo time)
create or replace function public.fun_week_start() returns timestamptz
language sql stable as $$
  select (((now() at time zone 'Africa/Cairo')::date - ((extract(dow from (now() at time zone 'Africa/Cairo'))::int + 1) % 7))::timestamp)
         at time zone 'Africa/Cairo'
$$;

-- the student's points, streak and badges
create or replace function public.fun_me()
returns table (total bigint, week bigint, streak int, best_streak int, correct bigint, watched bigint, badges text[])
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare d date[]; cur int := 0; best int := 0; run int := 0; prev date; today date := (now() at time zone 'Africa/Cairo')::date;
  tot bigint; wk bigint; cor bigint; wat bigint; b text[] := '{}'; top boolean;
begin
  if auth.uid() is null then return; end if;
  select coalesce(sum(amount) filter (where amount > 0), 0), coalesce(sum(amount) filter (where amount > 0 and created_at >= public.fun_week_start()), 0),
    count(*) filter (where kind = 'watch')
    into tot, wk, wat from public.fun_points where student_id = auth.uid();
  select count(*) into cor from public.fun_attempts where student_id = auth.uid() and fun_attempts.correct;
  select array_agg(x order by x) into d from (select distinct (created_at at time zone 'Africa/Cairo')::date as x
    from public.fun_points where student_id = auth.uid() and amount > 0) z;
  -- longest run and the run that reaches today (or yesterday)
  run := 0; prev := null;
  for i in 1 .. coalesce(array_length(d, 1), 0) loop
    if prev is not null and d[i] = prev + 1 then run := run + 1; else run := 1; end if;
    if run > best then best := run; end if;
    prev := d[i];
  end loop;
  if prev is not null and prev >= today - 1 then cur := run; end if;
  select exists (
    select 1 from (select subject_id, student_id, sum(amount) pts from public.fun_points
      where amount > 0 and created_at >= public.fun_week_start() and subject_id is not null group by 1, 2) w
    where w.student_id = auth.uid() and w.pts > 0
      and w.pts >= all (select sum(amount) from public.fun_points v where v.subject_id = w.subject_id and v.amount > 0
                        and v.created_at >= public.fun_week_start() group by v.student_id)) into top;
  if tot > 0 then b := array_append(b, 'first'); end if;
  if wat >= 10 then b := array_append(b, 'ten_lessons'); end if;
  if cor >= 25 then b := array_append(b, 'sharp'); end if;
  if best >= 7 then b := array_append(b, 'week_streak'); end if;
  if tot >= 500 then b := array_append(b, 'points500'); end if;
  if top then b := array_append(b, 'top_week'); end if;
  return query select tot, wk, cur, best, cor, wat, b;
end $$;

-- points per teacher (what the student can spend in each teacher's shop)
create or replace function public.fun_wallets()
returns table (teacher_id uuid, teacher_name text, balance bigint)
language sql stable security definer set search_path = public as $$
  select p.teacher_id, t.full_name, sum(p.amount)
  from public.fun_points p left join public.profiles t on t.id = p.teacher_id
  where p.student_id = auth.uid() and p.teacher_id is not null
  group by p.teacher_id, t.full_name
  having sum(p.amount) <> 0
  order by 3 desc
$$;

-- the top 10 of one course this week; names or student codes, as the admin chooses
create or replace function public.fun_board(p_subject uuid)
returns table (rank bigint, label text, points bigint, me boolean)
language sql stable security definer set search_path = public as $$
  with w as (
    select p.student_id, sum(p.amount) pts from public.fun_points p
    join public.profiles s on s.id = p.student_id and s.role = 'student' and not s.is_test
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
$$;

-- the shop: prizes of the teachers whose courses the student studies or has points with
create or replace function public.fun_shop()
returns table (id uuid, teacher_id uuid, teacher_name text, title text, details text, cost int, stock int, balance bigint)
language sql stable security definer set search_path = public as $$
  with me as (select id, university_id from public.profiles where id = auth.uid() and role = 'student'),
  teachers as (
    select distinct s.teacher_id from public.subjects s, me where s.university_id = me.university_id and s.published and s.teacher_id is not null
    union select distinct p.teacher_id from public.fun_points p where p.student_id = auth.uid() and p.teacher_id is not null)
  select z.id, z.teacher_id, t.full_name, z.title, z.details, z.cost, z.stock,
    coalesce((select sum(amount) from public.fun_points p where p.student_id = auth.uid() and p.teacher_id = z.teacher_id), 0)
  from public.fun_prizes z join public.profiles t on t.id = z.teacher_id
  where z.active and (z.stock is null or z.stock > 0) and z.teacher_id in (select teacher_id from teachers)
    and exists (select 1 from me)
  order by t.full_name, z.cost
$$;

-- a student asks for a prize: the points are held at once and come back if the teacher declines
create or replace function public.fun_redeem(p_prize uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare z record; bal bigint; pid uuid; rid uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then raise exception 'not allowed'; end if;
  select * into z from public.fun_prizes where id = p_prize and active for update;
  if not found then raise exception 'not found'; end if;
  if z.stock is not null and z.stock <= 0 then raise exception 'sold out'; end if;
  perform pg_advisory_xact_lock(hashtext('fun:' || auth.uid()::text));
  select coalesce(sum(amount), 0) into bal from public.fun_points where student_id = auth.uid() and teacher_id = z.teacher_id;
  if bal < z.cost then raise exception 'not enough points'; end if;
  insert into public.fun_points (student_id, teacher_id, kind, amount, ref) values (auth.uid(), z.teacher_id, 'redeem', -z.cost, z.id)
    returning id into pid;
  insert into public.fun_redeems (prize_id, prize_title, teacher_id, student_id, cost, points_id)
    values (z.id, z.title, z.teacher_id, auth.uid(), z.cost, pid) returning id into rid;
  if z.stock is not null then update public.fun_prizes set stock = stock - 1 where id = z.id; end if;
  return rid;
end $$;

-- the teacher (or the admin) gives the prize or declines (points back)
create or replace function public.fun_decide(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.fun_redeems where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if not (public.is_admin() or (r.teacher_id = auth.uid() and public.is_teacher())) then raise exception 'not allowed'; end if;
  if r.status <> 'waiting' then raise exception 'already decided'; end if;
  if not p_ok then
    insert into public.fun_points (student_id, teacher_id, kind, amount, ref) values (r.student_id, r.teacher_id, 'refund', r.cost, r.id);
    if r.prize_id is not null then update public.fun_prizes set stock = stock + 1 where id = r.prize_id and stock is not null; end if;
  end if;
  update public.fun_redeems set status = case when p_ok then 'approved' else 'declined' end,
    note = nullif(left(btrim(coalesce(p_note, '')), 300), ''), decided_at = now(), decided_by = auth.uid() where id = p_id;
end $$;

-- prize requests for the team page (with the student's code and name)
create or replace function public.fun_requests()
returns table (id uuid, prize_title text, teacher_id uuid, teacher_name text, student_id uuid, student_name text, student_code text,
  cost int, status text, note text, created_at timestamptz, decided_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.prize_title, r.teacher_id, t.full_name, r.student_id, s.full_name, s.student_code, r.cost, r.status, r.note, r.created_at, r.decided_at
  from public.fun_redeems r join public.profiles s on s.id = r.student_id left join public.profiles t on t.id = r.teacher_id
  where public.is_admin() or (r.teacher_id = auth.uid() and public.is_teacher())
  order by (r.status = 'waiting') desc, r.created_at desc
  limit 300
$$;

-- how many students answered each activity of a lesson, and how many were right (for the course's teacher)
create or replace function public.fun_lesson_stats(p_lesson uuid)
returns table (activity_id uuid, answered bigint, correct_n bigint)
language sql stable security definer set search_path = public as $$
  select a.id, count(t.student_id), count(t.student_id) filter (where t.correct)
  from public.fun_activities a left join public.fun_attempts t on t.activity_id = a.id
  where a.lesson_id = p_lesson and public.owns_subject(a.subject_id)
  group by a.id
$$;

do $$
declare f text;
begin
  foreach f in array array['fun_lesson_stats(uuid)','fun_lesson_on(uuid)','my_lesson_fun(uuid)','fun_answer(uuid, jsonb)','fun_me()','fun_wallets()',
    'fun_board(uuid)','fun_shop()','fun_redeem(uuid)','fun_decide(uuid, boolean, text)','fun_requests()','fun_week_start()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end $$;

-- ===================================================================================
-- Round 22: BoUdy Quest (game, question bank, levels, ranking)
-- ===================================================================================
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


-- ============================================================ round 22b (update_2026-12-14r_round22b.sql)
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


-- Round 23 (Dec 15): promo codes
-- * The student's promo card shows the course price before and after the code (the code works on the price
--   after any discount already set on the course). my_promos() now also returns the course price fields.
-- * New kind of code: "first N new students". Each new sign-up, in sign-up order, gets it until the number the
--   admin set is used up; then it stops by itself. The count goes down inside the database, row-locked, so two
--   students signing up at the same moment can never both take the last one. Test accounts don't use up a place.
-- * New kind of code: "random draw". The admin picks how many registered students win (and, if he likes, one track);
--   the database draws them at random, fairly and with no repeats. Test, blocked, removed and not-yet-approved
--   accounts are never drawn, nor students who already have the course open.
-- * Each code says where the student sends the screenshot: the academy's WhatsApp (or Messages), a group link,
--   a post on their own page that mentions the academy's page, or a comment on one post. Links must start with https://
-- Run after round 22b. Safe to run twice.

alter table public.promo_codes drop constraint if exists promo_codes_target_check;
alter table public.promo_codes add constraint promo_codes_target_check check (target in ('people','random','first','draw'));

alter table public.promo_codes add column if not exists share_kind text not null default 'whatsapp';
alter table public.promo_codes drop constraint if exists promo_codes_share_kind_check;
alter table public.promo_codes add constraint promo_codes_share_kind_check check (share_kind in ('whatsapp','group','post','comment'));
alter table public.promo_codes add column if not exists share_link text;
alter table public.promo_codes drop constraint if exists promo_codes_share_link_check;
alter table public.promo_codes add constraint promo_codes_share_link_check
  check (share_link is null or (char_length(share_link) <= 500 and share_link ~ '^https://[^[:space:]<>"]+$'));
alter table public.promo_codes drop constraint if exists promo_codes_share_need_link;
alter table public.promo_codes add constraint promo_codes_share_need_link check (share_kind = 'whatsapp' or share_link is not null);
-- the track a draw was limited to (empty = every track)
alter table public.promo_codes add column if not exists draw_track uuid references public.universities(id) on delete set null;

-- random draw: give a "draw" code to p_count registered students picked at random (admin only).
-- Can be run again on the same code to draw more; a student never wins the same code twice.
create or replace function public.promo_draw(p_promo uuid, p_count int) returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int; v_uni uuid; v_fac text; v_lvl text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into c from public.promo_codes where id = p_promo for update;
  if not found or c.target <> 'draw' or not c.active or (c.expires_at is not null and c.expires_at <= now()) then return 0; end if;
  if c.subject_id is not null then
    select university_id, faculty, level into v_uni, v_fac, v_lvl from public.subjects where id = c.subject_id;
  end if;
  insert into public.promo_offers (promo_id, student_id)
    select c.id, p.id from public.profiles p
    where p.role = 'student' and p.removed_at is null and not p.blocked and not p.is_test and p.approval = 'approved'
      and (c.draw_track is null or p.university_id = c.draw_track)
      and (c.subject_id is null or (
            p.university_id = v_uni
            and (v_fac is null or p.faculty is null or p.faculty = v_fac)
            and (v_lvl is null or p.study_year is null or p.study_year = v_lvl)
            and not public.has_subject_access(p.id, c.subject_id)))
      and not exists (select 1 from public.promo_offers o where o.promo_id = c.id and o.student_id = p.id)
    order by random()
    limit greatest(1, least(coalesce(p_count, 0), 1000))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.promo_draw(uuid, int) from public, anon;
grant execute on function public.promo_draw(uuid, int) to authenticated, service_role;

-- called by the server right after a sign-up: a promo for this new student
-- (1) a code made for their email / number, (2) a "first N new students" code with places left (oldest code first),
-- (3) a random code with places left, by its chance
create or replace function public.offer_promo(p_student uuid) returns text
language plpgsql security definer set search_path = public as $$
declare st record; pr record;
begin
  select id, email, phone, role, is_test into st from public.profiles where id = p_student;
  if not found or st.role <> 'student' then return null; end if;
  select * into pr from public.promo_codes c
    where c.active and (c.expires_at is null or c.expires_at > now()) and c.target = 'people'
      and public.promo_matches(c.people, st.email, st.phone)
      and not exists (select 1 from public.promo_offers o where o.promo_id = c.id and o.student_id = p_student)
    order by c.created_at desc limit 1;
  if found then
    insert into public.promo_offers (promo_id, student_id) values (pr.id, p_student) on conflict do nothing;
    return pr.code;
  end if;
  -- first come, first served: the row lock makes sign-ups at the same moment wait their turn
  for pr in
    select * from public.promo_codes c
      where c.active and (c.expires_at is null or c.expires_at > now()) and c.target = 'first' and c.random_left > 0
        and not exists (select 1 from public.promo_offers o where o.promo_id = c.id and o.student_id = p_student)
      order by c.created_at, c.id for update
  loop
    if not coalesce(st.is_test, false) then
      update public.promo_codes set random_left = random_left - 1 where id = pr.id and random_left > 0;
      if not found then continue; end if;
    end if;
    insert into public.promo_offers (promo_id, student_id) values (pr.id, p_student) on conflict do nothing;
    return pr.code;
  end loop;
  select * into pr from public.promo_codes c
    where c.active and (c.expires_at is null or c.expires_at > now()) and c.target = 'random' and c.random_left > 0
    order by random() limit 1 for update;
  if not found or random() * 100 >= pr.chance then return null; end if;
  if not coalesce(st.is_test, false) then
    update public.promo_codes set random_left = random_left - 1 where id = pr.id and random_left > 0;
    if not found then return null; end if;
  end if;
  insert into public.promo_offers (promo_id, student_id) values (pr.id, p_student) on conflict do nothing;
  return pr.code;
end $$;
revoke all on function public.offer_promo(uuid) from public, anon, authenticated;
grant execute on function public.offer_promo(uuid) to service_role;

-- the student's own promos, with the course price (before the code) for the card
drop function if exists public.my_promos();
create function public.my_promos()
returns table (promo_id uuid, code text, subject_id uuid, subject_name text, discount_kind text, discount numeric,
  redeemed_at timestamptz, expires_at timestamptz, usable boolean,
  month_price numeric, discount_on boolean, discount_price numeric, share_kind text, share_link text)
language sql stable security definer set search_path = public as $$
  select c.id, c.code, c.subject_id, s.name, c.discount_kind, c.discount, o.redeemed_at, c.expires_at,
    c.active and (c.expires_at is null or c.expires_at > now()),
    s.month_price, s.discount_on, s.discount_price, c.share_kind, c.share_link
  from public.promo_offers o join public.promo_codes c on c.id = o.promo_id
  left join public.subjects s on s.id = c.subject_id
  where o.student_id = auth.uid()
  order by o.offered_at desc
$$;
revoke all on function public.my_promos() from public, anon;
grant execute on function public.my_promos() to authenticated, service_role;

notify pgrst, 'reload schema';


-- ============================================================ round 24 (update_2026-12-15t_round24.sql)
-- Round 24 (Dec 15): the promo card stays for the code's whole period, then goes away by itself
-- * A code for one course stops showing once that course is opened for the student.
-- * A code for "any course" stops showing once a new course is opened for the student after they activated it.
-- * Every code stops showing when its end date passes (as before).
-- my_promos() now also returns "done" = the student already got the course, so the card is hidden.
-- Run after round 23. Safe to run twice.

alter table public.promo_offers add column if not exists open_before uuid[];

-- the courses a student can enter right now (opened by the academy, or with a running subscription), minus locked ones
create or replace function public.promo_open_subjects(p_student uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x.sid), '{}') from (
    select subject_id sid from public.access_overrides
      where student_id = p_student and lesson_id is null and state in ('open','all')
    union
    select subject_id from public.subscriptions
      where student_id = p_student and now() between starts_at and ends_at
  ) x
  where not exists (select 1 from public.access_overrides l
    where l.student_id = p_student and l.subject_id = x.sid and l.lesson_id is null and l.state = 'locked')
$$;
revoke all on function public.promo_open_subjects(uuid) from public, anon, authenticated;
grant execute on function public.promo_open_subjects(uuid) to service_role;

-- the student types the code they were shown (now also remembers which courses were already open)
create or replace function public.redeem_promo(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; o record; k text := upper(btrim(coalesce(p_code, '')));
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then
    raise exception 'not allowed';
  end if;
  select * into c from public.promo_codes where code = k;
  if not found then return jsonb_build_object('ok', false, 'why', 'wrong'); end if;
  select * into o from public.promo_offers where promo_id = c.id and student_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'wrong'); end if;
  if not c.active or (c.expires_at is not null and c.expires_at <= now()) then return jsonb_build_object('ok', false, 'why', 'ended'); end if;
  if o.redeemed_at is null then
    update public.promo_offers set redeemed_at = now(), open_before = public.promo_open_subjects(auth.uid())
      where promo_id = c.id and student_id = auth.uid();
  end if;
  return jsonb_build_object('ok', true, 'code', c.code, 'kind', c.discount_kind, 'discount', c.discount,
    'subject', (select name from public.subjects where id = c.subject_id));
end $$;
revoke all on function public.redeem_promo(text) from public, anon;
grant execute on function public.redeem_promo(text) to authenticated, service_role;

-- the student's own promos, with the course price, where to send the screenshot, and whether they already got the course
drop function if exists public.my_promos();
create function public.my_promos()
returns table (promo_id uuid, code text, subject_id uuid, subject_name text, discount_kind text, discount numeric,
  redeemed_at timestamptz, expires_at timestamptz, usable boolean,
  month_price numeric, discount_on boolean, discount_price numeric, share_kind text, share_link text, done boolean)
language sql stable security definer set search_path = public as $$
  with mine as (select public.promo_open_subjects(auth.uid()) a)
  select c.id, c.code, c.subject_id, s.name, c.discount_kind, c.discount, o.redeemed_at, c.expires_at,
    c.active and (c.expires_at is null or c.expires_at > now()),
    s.month_price, s.discount_on, s.discount_price, c.share_kind, c.share_link,
    case
      when c.subject_id is not null then c.subject_id = any (mine.a)
      when o.redeemed_at is null then false
      when o.open_before is not null then exists (select 1 from unnest(mine.a) x where not (x = any (o.open_before)))
      -- activated before round 24: a course opened after the code was activated
      else exists (select 1 from public.access_overrides v where v.student_id = o.student_id and v.lesson_id is null
                     and v.state in ('open','all') and v.created_at >= o.redeemed_at and v.subject_id = any (mine.a))
        or exists (select 1 from public.subscriptions b where b.student_id = o.student_id and b.created_at >= o.redeemed_at
                     and b.subject_id = any (mine.a))
    end
  from public.promo_offers o join public.promo_codes c on c.id = o.promo_id
  left join public.subjects s on s.id = c.subject_id
  cross join mine
  where o.student_id = auth.uid()
  order by o.offered_at desc
$$;
revoke all on function public.my_promos() from public, anon;
grant execute on function public.my_promos() to authenticated, service_role;

notify pgrst, 'reload schema';

-- ============ round 25 (update_2026-12-15u_round25.sql)
-- round 25: the admin sets a task's amount after the task is done, not when giving it.
-- Run after update_2026-12-15t_round24.sql. Safe to run twice.

-- amount_pending = the admin still has to set the amount; nothing is added to the person's dues until then
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'staff_tasks' and column_name = 'amount_pending') then
    alter table public.staff_tasks add column amount_pending boolean not null default false;
    -- running tasks that were given no amount now wait for one after they are done
    update public.staff_tasks set amount_pending = true
      where status in ('open','returned') and amount = 0 and ledger_id is null;
  end if;
end $$;

-- the amount of a finished task can't change, except once through task_set_amount
create or replace function public.staff_tasks_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.status in ('done','approved')
     and (new.amount is distinct from old.amount or new.amount_pending is distinct from old.amount_pending)
     and coalesce(current_setting('app.task_amount', true), '') <> '1' then
    raise exception 'finished task';
  end if;
  if tg_op = 'UPDATE' and old.status in ('done','approved') and new.status = old.status
     and (new.assignee is distinct from old.assignee or new.proof is distinct from old.proof) then
    raise exception 'finished task';
  end if;
  if tg_op = 'INSERT' and not exists (select 1 from public.profiles p where p.id = new.assignee
       and p.role in ('teacher','assistant','manager','admin') and not p.blocked and p.removed_at is null) then
    raise exception 'not a team member';
  end if;
  return new;
end $$;

-- the person's own tasks; the amount shows only once the task is done and its amount is set
create or replace function public.my_tasks()
returns table (id uuid, title text, details text, proof text, lesson_id uuid, lesson_field text, lesson_title text,
  subject_name text, grant_kind text, starts_at timestamptz, due_at timestamptz, amount numeric, status text,
  proof_url text, proof_name text, has_file boolean, done_at timestamptz, late boolean, review_note text,
  reviewed_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.title, t.details, t.proof, t.lesson_id, t.lesson_field, l.title, s.name, t.grant_kind, t.starts_at, t.due_at,
    case when t.status in ('done','approved') and not t.amount_pending then t.amount else null end, t.status,
    t.proof_url, t.proof_name, t.proof_path is not null, t.done_at, t.late, t.review_note, t.reviewed_at, t.created_at
  from public.staff_tasks t
  left join public.lessons l on l.id = t.lesson_id
  left join public.subjects s on s.id = l.subject_id
  where t.assignee = auth.uid()
  order by t.created_at desc
  limit 300
$$;

-- "Done": as before, but a task whose amount is still to be set adds nothing to the balance yet
create or replace function public.task_done(p_id uuid, p_url text, p_path text, p_name text) returns numeric
language plpgsql security definer set search_path = public as $$
declare r record; u text := nullif(btrim(coalesce(p_url, '')), ''); fp text := nullif(btrim(coalesce(p_path, '')), ''); lid uuid;
begin
  select * into r from public.staff_tasks where id = p_id for update;
  if not found or r.assignee is distinct from auth.uid() then raise exception 'not found'; end if;
  if coalesce((select blocked from public.profiles where id = auth.uid()), true) then raise exception 'not allowed'; end if;
  if r.status not in ('open','returned') then raise exception 'already done'; end if;
  if r.proof = 'link' then
    if u is null or u !~ '^https://[^[:space:]]+$' or char_length(u) > 500 then raise exception 'bad link'; end if;
  else
    u := null;
  end if;
  if r.proof = 'file' then
    if fp is null or fp not like (p_id::text || '/%') or fp like '%..%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'task-files' and o.name = fp) then
      raise exception 'no file';
    end if;
  else
    fp := null;
  end if;
  if r.lesson_id is not null and r.lesson_field is not null and u is not null then
    insert into public.lesson_videos (lesson_id) values (r.lesson_id) on conflict (lesson_id) do nothing;
    if r.lesson_field = 'pdf' then update public.lesson_videos set pdf_url = u where lesson_id = r.lesson_id;
    elsif r.lesson_field = 'video' then update public.lesson_videos set solution_url = u where lesson_id = r.lesson_id;
    else update public.lesson_videos set solution_pdf_url = u where lesson_id = r.lesson_id; end if;
  end if;
  if r.amount > 0 and not r.amount_pending then
    insert into public.pay_ledger (staff_id, kind, amount, note, task_id, created_by)
      values (r.assignee, 'bonus', r.amount, left('Task · ' || r.title, 300), r.id, null)
      returning id into lid;
  end if;
  update public.staff_tasks set status = 'done', proof_url = u, proof_path = fp,
    proof_name = nullif(left(btrim(coalesce(p_name, '')), 200), ''), done_at = now(),
    late = (r.due_at is not null and now() > r.due_at), ledger_id = lid
    where id = p_id;
  return case when r.amount_pending then 0 else r.amount end;
end $$;

-- the admin sets the amount of a finished task (0 allowed); only now is it added to the person's dues
create or replace function public.task_set_amount(p_id uuid, p_amount numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare r record; a numeric(10,2); lid uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  a := round(coalesce(p_amount, -1), 2);
  if a < 0 or a > 100000 then raise exception 'bad amount'; end if;
  select * into r from public.staff_tasks where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if r.status not in ('done','approved') then raise exception 'not done'; end if;
  if not r.amount_pending then raise exception 'already set'; end if;
  if a > 0 then
    insert into public.pay_ledger (staff_id, kind, amount, note, task_id, created_by)
      values (r.assignee, 'bonus', a, left('Task · ' || r.title, 300), r.id, auth.uid())
      returning id into lid;
  end if;
  perform set_config('app.task_amount', '1', true);
  update public.staff_tasks set amount = a, amount_pending = false, ledger_id = lid where id = p_id;
  perform set_config('app.task_amount', '', true);
  return a;
end $$;

-- the admin accepts a finished task (its amount must be set first), or sends it back
-- (an amount already added is taken back off the balance; the amount itself stays for the next "Done")
create or replace function public.task_review(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; paid boolean; n text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into r from public.staff_tasks where id = p_id for update;
  if not found then raise exception 'not found'; end if;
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

revoke all on function public.task_set_amount(uuid, numeric) from public, anon;
grant execute on function public.task_set_amount(uuid, numeric) to authenticated, service_role;

-- "Pay out" part of the balance: any amount above 0 up to the balance (e.g. half now, half later). Admin only.
create or replace function public.pay_out_amount(p_staff uuid, p_amount numeric, p_note text default null) returns numeric
language plpgsql security definer set search_path = public as $$
declare bal numeric; a numeric(10,2);
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('payout:' || p_staff::text));
  bal := public.staff_balance(p_staff);
  if bal <= 0 then raise exception 'nothing to pay'; end if;
  a := round(coalesce(p_amount, bal), 2);
  if a <= 0 then raise exception 'bad amount'; end if;
  if a > bal then raise exception 'more than balance'; end if;
  insert into public.pay_ledger (staff_id, kind, amount, note) values (p_staff, 'payout', a, nullif(left(btrim(coalesce(p_note, '')), 300), ''));
  return a;
end $$;
revoke all on function public.pay_out_amount(uuid, numeric, text) from public, anon;
grant execute on function public.pay_out_amount(uuid, numeric, text) to authenticated, service_role;

notify pgrst, 'reload schema';

-- ============ round 26 (update_2026-12-15v_round26.sql)
-- round 26: teachers are paid by a share of what students pay, and the admin decides per teacher
-- who takes the money from students (the teacher himself, or the academy).
-- Run after update_2026-12-15u_round25.sql. Safe to run twice.

-- ============ 1) per-teacher terms ============
-- collects_self = the teacher takes the money from his students and opens his own courses and lectures for them.
--   Off (the default): only the admin (and the admin team, through the admin) opens his courses, the academy takes the money.
-- settle_on = the date the admin set for the next transfer; pay_to = where the teacher sends the academy's share.
-- The academy's percentage stays in revenue_shares (teacher_percent = 100 - academy percent).
create table if not exists public.teacher_terms (
  staff_id uuid primary key references public.profiles(id) on delete cascade,
  collects_self boolean not null default false,
  settle_on date,
  pay_to text check (pay_to is null or char_length(pay_to) <= 200),
  updated_by uuid references public.profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.teacher_terms enable row level security;
drop policy if exists tt_read on public.teacher_terms;
drop policy if exists tt_write on public.teacher_terms;
create policy tt_read on public.teacher_terms for select to authenticated using (public.is_admin() or staff_id = auth.uid());
create policy tt_write on public.teacher_terms for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.teacher_terms from anon;
grant select, insert, update, delete on public.teacher_terms to authenticated;
grant all on public.teacher_terms to service_role;

-- ============ 2) who may open or lock a course, a lecture or a review for a student ============
-- the admin: every course; a teacher: his own courses, only when he takes the money himself
create or replace function public.staff_can_open(p_staff uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.blocked then false
      when p.role = 'admin' then true
      when p.role = 'teacher' then public.staff_has_subject(p_staff, p_subject)
        and exists (select 1 from public.teacher_terms tt where tt.staff_id = p_staff and tt.collects_self)
      else false end
    from public.profiles p where p.id = p_staff), false)
$$;
create or replace function public.can_open_access(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.staff_can_open(auth.uid(), sid)
$$;
revoke execute on function public.staff_can_open(uuid, uuid) from public, anon;
revoke execute on function public.can_open_access(uuid) from public, anon;
grant execute on function public.staff_can_open(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_open_access(uuid) to authenticated, service_role;

drop policy if exists ov_staff on public.access_overrides;
create policy ov_staff on public.access_overrides for all to authenticated
  using (public.can_open_access(subject_id))
  with check (public.can_open_access(subject_id)
    and (lesson_id is null or exists(select 1 from public.lessons l where l.id = lesson_id and l.subject_id = access_overrides.subject_id)));

drop policy if exists ra_staff on public.review_access;
create policy ra_staff on public.review_access for all to authenticated
  using (public.can_open_access((select subject_id from public.reviews where id = review_id)))
  with check (public.can_open_access((select subject_id from public.reviews where id = review_id)));

-- a student's request: the teacher may approve it only when he takes the money himself
create or replace function public.set_access_request(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare q record; sv text;
begin
  select * into q from public.access_requests where id = p_id;
  if q is null then raise exception 'not found'; end if;
  if p_status not in ('new','contacted','approved','declined') then raise exception 'bad status'; end if;
  if p_status in ('approved','declined') then
    if not (public.is_admin() or public.can_open_access(q.subject_id)) then raise exception 'not allowed'; end if;
  else
    if not (public.is_admin() or public.is_manager() or public.owns_subject(q.subject_id)) then raise exception 'not allowed'; end if;
  end if;
  if p_status = 'approved' then
    select state into sv from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id is null;
    if sv is null or sv = 'locked' then
      delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id is null;
      insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, null, 'open');
    end if;
    if q.lesson_id is not null then
      delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id = q.lesson_id;
      insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, q.lesson_id, 'open');
    end if;
    if q.review_id is not null then
      insert into public.review_access (student_id, review_id, state) values (q.student_id, q.review_id, 'open')
        on conflict (student_id, review_id) do update set state = 'open';
    end if;
  end if;
  update public.access_requests set
    status = p_status,
    note = case when p_note is null then note else nullif(left(btrim(p_note), 1000), '') end,
    contacted_by = case when p_status = 'contacted' then auth.uid() when p_status = 'new' then null else contacted_by end,
    contacted_at = case when p_status = 'contacted' then now() when p_status = 'new' then null else contacted_at end,
    decided_by = case when p_status in ('approved','declined') then auth.uid() else null end,
    decided_at = case when p_status in ('approved','declined') then now() else null end
  where id = p_id;
end $$;
revoke execute on function public.set_access_request(uuid, text, text) from public, anon;
grant execute on function public.set_access_request(uuid, text, text) to authenticated;

-- ============ 3) every paid opening is written down once, with its price ============
-- course = all lectures of a course (the course price, or the lectures' prices when the course has none);
-- lesson = one lecture; review = one review. Entering a course alone, free items and test students are not written.
-- collector = who took the money: the teacher (he opened it himself) or the academy (the admin opened it).
create table if not exists public.access_sales (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.profiles(id) on delete set null,
  subject_id uuid references public.subjects(id) on delete set null,
  item_kind text not null check (item_kind in ('course','lesson','review')),
  item_id uuid not null,
  title text,
  teacher_id uuid references public.profiles(id) on delete set null,
  price numeric(10,2) not null check (price >= 0 and price <= 1000000),
  teacher_percent numeric(5,2) not null check (teacher_percent >= 0 and teacher_percent <= 100),
  collector text not null check (collector in ('teacher','academy')),
  opened_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_by uuid references public.profiles(id) on delete set null,
  edited_at timestamptz,
  constraint access_sales_once unique (student_id, item_kind, item_id)
);
create index if not exists access_sales_teacher on public.access_sales (teacher_id, created_at desc);
alter table public.access_sales enable row level security;
drop policy if exists as_read on public.access_sales;
drop policy if exists as_delete on public.access_sales;
create policy as_read on public.access_sales for select to authenticated using (public.is_admin() or teacher_id = auth.uid());
create policy as_delete on public.access_sales for delete to authenticated using (public.is_admin());
revoke all on public.access_sales from anon;
grant select, delete on public.access_sales to authenticated;
grant all on public.access_sales to service_role;

-- the teacher's percentage now: course > teacher > academy default > 70
create or replace function public.teacher_percent_now(p_teacher uuid, p_subject uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select teacher_percent from public.revenue_shares where subject_id = p_subject and staff_id is null),
    (select teacher_percent from public.revenue_shares where staff_id = p_teacher and subject_id is null),
    (select teacher_percent from public.revenue_shares where staff_id is null and subject_id is null),
    70)
$$;
revoke execute on function public.teacher_percent_now(uuid, uuid) from public, anon;
grant execute on function public.teacher_percent_now(uuid, uuid) to authenticated, service_role;

create or replace function public.record_access_sale(p_student uuid, p_subject uuid, p_kind text, p_item uuid, p_title text, p_price numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_role text; v_teacher uuid; v_coll text;
begin
  if p_price is null or p_price <= 0 then return; end if;
  -- only openings by the admin or a teacher (not codes, not the system)
  select role into v_role from public.profiles where id = auth.uid() and not blocked;
  if v_role is null or v_role not in ('admin','teacher') then return; end if;
  if exists (select 1 from public.profiles where id = p_student and (is_test or role <> 'student')) then return; end if;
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
end $$;
revoke execute on function public.record_access_sale(uuid, uuid, text, uuid, text, numeric) from public, anon, authenticated;

create or replace function public.access_sale_ov() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record; l record; v numeric;
begin
  if tg_op = 'UPDATE' and old.state = new.state then return null; end if;
  if new.lesson_id is null and new.state = 'all' then
    select id, name, month_price, discount_on, discount_price into s from public.subjects where id = new.subject_id;
    if s.id is null then return null; end if;
    v := case when s.discount_on and s.discount_price is not null and s.discount_price < s.month_price then s.discount_price else s.month_price end;
    if coalesce(v, 0) <= 0 then
      select coalesce(sum(case when discount_on and discount_price is not null and discount_price < price then discount_price else price end), 0)
        into v from public.lessons where subject_id = new.subject_id and not free_preview;
    end if;
    perform public.record_access_sale(new.student_id, new.subject_id, 'course', new.subject_id, s.name, v);
  elsif new.lesson_id is not null and new.state = 'open' then
    select id, title, price, discount_on, discount_price, free_preview into l from public.lessons where id = new.lesson_id;
    if l.id is null or l.free_preview then return null; end if;
    v := case when l.discount_on and l.discount_price is not null and l.discount_price < l.price then l.discount_price else l.price end;
    perform public.record_access_sale(new.student_id, new.subject_id, 'lesson', new.lesson_id, l.title, v);
  end if;
  return null;
end $$;
drop trigger if exists access_sale_ov on public.access_overrides;
create trigger access_sale_ov after insert or update of state on public.access_overrides
  for each row execute function public.access_sale_ov();

create or replace function public.access_sale_ra() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; v numeric;
begin
  if new.state <> 'open' or (tg_op = 'UPDATE' and old.state = new.state) then return null; end if;
  select id, subject_id, title, price, discount_on, discount_price, free into r from public.reviews where id = new.review_id;
  if r.id is null or r.free then return null; end if;
  v := case when r.discount_on and r.discount_price is not null and r.discount_price < r.price then r.discount_price else r.price end;
  perform public.record_access_sale(new.student_id, r.subject_id, 'review', new.review_id, r.title, v);
  return null;
end $$;
drop trigger if exists access_sale_ra on public.review_access;
create trigger access_sale_ra after insert or update of state on public.review_access
  for each row execute function public.access_sale_ra();

-- the admin corrects an opening (another price, e.g. after a promo code, or 0 = no charge) or says who took the money
create or replace function public.edit_access_sale(p_id uuid, p_price numeric, p_collector text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_price is null or p_price < 0 or p_price > 1000000 then raise exception 'bad amount'; end if;
  if p_collector is not null and p_collector not in ('teacher','academy') then raise exception 'bad collector'; end if;
  update public.access_sales set price = round(p_price, 2), collector = coalesce(p_collector, collector),
    edited_by = auth.uid(), edited_at = now() where id = p_id;
  if not found then raise exception 'not found'; end if;
end $$;
revoke execute on function public.edit_access_sale(uuid, numeric, text) from public, anon;
grant execute on function public.edit_access_sale(uuid, numeric, text) to authenticated;

-- ============ 4) transfers between a teacher and the academy (recorded by the admin) ============
-- to_academy = the teacher sent the academy its share; to_teacher = the academy paid the teacher his share
create table if not exists public.teacher_settlements (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  direction text not null check (direction in ('to_academy','to_teacher')),
  amount numeric(10,2) not null check (amount > 0 and amount <= 1000000),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists teacher_settlements_teacher on public.teacher_settlements (teacher_id, created_at desc);
alter table public.teacher_settlements enable row level security;
drop policy if exists ts_read on public.teacher_settlements;
drop policy if exists ts_write on public.teacher_settlements;
create policy ts_read on public.teacher_settlements for select to authenticated using (public.is_admin() or teacher_id = auth.uid());
create policy ts_write on public.teacher_settlements for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.teacher_settlements from anon;
grant select, insert, delete on public.teacher_settlements to authenticated;
grant all on public.teacher_settlements to service_role;

-- a teacher's account with the academy. balance > 0: the academy owes the teacher; < 0: the teacher owes the academy.
create or replace function public.teacher_account(p_teacher uuid)
returns table (sales bigint, sales_total numeric, teacher_earned numeric, teacher_collected numeric, academy_collected numeric,
               owes_academy numeric, owed_by_academy numeric, paid_to_academy numeric, paid_to_teacher numeric, balance numeric)
language sql stable security definer set search_path = public as $$
  with ok as (select public.is_admin() or p_teacher = auth.uid() as yes),
  s as (select * from public.access_sales where teacher_id = p_teacher and (select yes from ok)),
  m as (select * from public.teacher_settlements where teacher_id = p_teacher and (select yes from ok)),
  a as (select
      count(*) as n,
      coalesce(sum(price), 0) as total,
      coalesce(sum(round(price * teacher_percent / 100, 2)), 0) as earned,
      coalesce(sum(price) filter (where collector = 'teacher'), 0) as t_coll,
      coalesce(sum(price) filter (where collector = 'academy'), 0) as a_coll,
      coalesce(sum(price - round(price * teacher_percent / 100, 2)) filter (where collector = 'teacher'), 0) as owes,
      coalesce(sum(round(price * teacher_percent / 100, 2)) filter (where collector = 'academy'), 0) as owed
    from s),
  b as (select
      coalesce(sum(amount) filter (where direction = 'to_academy'), 0) as to_a,
      coalesce(sum(amount) filter (where direction = 'to_teacher'), 0) as to_t
    from m)
  select a.n, a.total, a.earned, a.t_coll, a.a_coll, a.owes, a.owed, b.to_a, b.to_t,
         (a.owed - b.to_t) - (a.owes - b.to_a)
  from a, b
$$;
revoke execute on function public.teacher_account(uuid) from public, anon;
grant execute on function public.teacher_account(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';


-- ============ round 27 (update_2026-12-15w_round27.sql)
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

-- ============ round 28 (update_2026-12-15x_round28.sql)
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

-- ============ round 29 (update_2026-12-15y_round29.sql)
-- BoUdy Academy, update 15y (round 29). Safe to run more than once. Run after 15x (round 28).
-- 1) "Request to open this course" opens a support chat with the academy about that course
--    (the request also reaches «طلبات فتح الكورسات» as before). The student can write in that chat
--    while the course is still locked.
-- 2) Contest signup for students with no course: paid game entry is switched on once (the admin can still turn it off).

-- ============ 1) the course-request chat ============
alter table public.chats add column if not exists purpose text;
alter table public.chats add column if not exists request_id uuid references public.access_requests(id) on delete set null;
alter table public.chats drop constraint if exists chats_purpose_check;
alter table public.chats add constraint chats_purpose_check check (purpose is null or purpose = 'open_request');

-- the student taps "Request to open this course": the request (as before) + one open chat about it.
-- Asking again returns the same open chat. Returns {chat, request, fresh}.
create or replace function public.open_course_request(p_subject uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me record; s record; rid uuid; cid uuid; fresh boolean := false;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role <> 'student' or not public.me_active() then raise exception 'not allowed'; end if;
  select id, name into s from public.subjects where id = p_subject and published;
  if s.id is null then raise exception 'no such course'; end if;
  rid := public.request_access(p_subject, null, null);
  select id into cid from public.chats
    where student_id = auth.uid() and subject_id = p_subject and purpose = 'open_request' and status = 'open'
    order by created_at desc limit 1;
  if cid is null then
    insert into public.chats (student_id, subject_id, title, purpose, request_id)
      values (auth.uid(), p_subject, left('طلب فتح الكورس: ' || s.name, 80), 'open_request', rid)
      returning id into cid;
    insert into public.chat_messages (chat_id, sender_id, kind, body)
      values (cid, auth.uid(), 'text', left('أرغب في فتح كورس ' || s.name || '.'
        || case when coalesce(me.student_code, '') <> '' then ' كود الطالب: ' || me.student_code else '' end, 2000));
    fresh := true;
  else
    update public.chats set request_id = rid where id = cid and request_id is distinct from rid;
  end if;
  return jsonb_build_object('chat', cid, 'request', rid, 'fresh', fresh);
end $$;
revoke execute on function public.open_course_request(uuid) from public, anon;
grant execute on function public.open_course_request(uuid) to authenticated;

-- the student may write in their own open course-request chat even though the course is locked
create or replace function public.can_post_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.status = 'open' and (
      (c.student_id = auth.uid() and (public.student_can_chat(auth.uid(), c.subject_id)
         or (c.purpose = 'open_request' and public.me_active())))
      or (public.staff_can_chat(auth.uid(), c.subject_id) and public.chat_visible_to_staff(auth.uid(), c.id)))
    from public.chats c where c.id = p_chat), false)
$$;
revoke execute on function public.can_post_chat(uuid) from public, anon;
grant execute on function public.can_post_chat(uuid) to authenticated, service_role;

-- ============ 2) contest signup on for students with no course (once) ============
alter table public.fun_settings add column if not exists quest_pass_r29 boolean not null default false;
update public.fun_settings set quest_pass_on = true, quest_pass_r29 = true where id and not quest_pass_r29;


-- ============ round 30 (update_2026-12-16z_round30.sql)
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


-- ============ round 31 (update_2026-12-17a_round31.sql)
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

-- ============ speed fix (update_2026-12-19a_speed.sql)
-- Speed fix (Dec 19): index every unindexed foreign key, and wrap auth.uid()/jwt()/role()
-- in (select ...) inside RLS policies so Postgres evaluates them once per query, not per row.
-- No data changes; policy logic is identical.
do $$
declare r record; cols text; q text; w text;
begin
  for r in
    select c.conrelid, c.conname, c.conkey, n.nspname, cl.relname
    from pg_constraint c join pg_class cl on cl.oid=c.conrelid join pg_namespace n on n.oid=cl.relnamespace
    where c.contype='f' and n.nspname='public'
      and not exists (select 1 from pg_index i where i.indrelid=c.conrelid
        and (i.indkey::int2[])[0:array_length(c.conkey,1)-1] @> c.conkey
        and c.conkey @> (i.indkey::int2[])[0:array_length(c.conkey,1)-1])
  loop
    select string_agg(quote_ident(a.attname), ', ' order by k.ord) into cols
    from unnest(r.conkey) with ordinality k(attnum,ord)
    join pg_attribute a on a.attrelid=r.conrelid and a.attnum=k.attnum;
    execute format('create index if not exists %I on %I.%I (%s)',
      left('ix_fk_'||r.relname||'_'||r.conname,63), r.nspname, r.relname, cols);
  end loop;

  for r in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname='public'
      and (coalesce(qual,'')||coalesce(with_check,'')) ~ '(?<!SELECT )auth\.(uid|jwt|role)\(\)'
  loop
    q := case when r.qual is not null then ' using ('||regexp_replace(r.qual,'(?<!SELECT )auth\.(uid|jwt|role)\(\)','(select auth.\1())','g')||')' else '' end;
    w := case when r.with_check is not null then ' with check ('||regexp_replace(r.with_check,'(?<!SELECT )auth\.(uid|jwt|role)\(\)','(select auth.\1())','g')||')' else '' end;
    execute format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename) || q || w;
  end loop;
end $$;

-- ============ round 32 (update_2026-12-19b_round32.sql)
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
