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
