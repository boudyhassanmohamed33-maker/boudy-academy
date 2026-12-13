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
  state text not null check (state in ('open','locked')),
  created_at timestamptz not null default now(),
  unique nulls not distinct (student_id, subject_id, lesson_id)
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
  if ov = 'open' then return true; end if;
  return exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = p_subject and now() between starts_at and ends_at);
end $$;

-- the one rule for watching a lesson (used by the server before it hands out any video or file)
create or replace function public.can_view_lesson(p_student uuid, p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare l record; r text; ov text;
begin
  -- a signed-in user may only ask about themselves (the server itself has no auth.uid())
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  select role into r from public.profiles where id = p_student and not blocked;
  if r is null then return false; end if;
  select * into l from public.lessons where id = p_lesson;
  if l is null then return false; end if;
  if r in ('teacher','admin') then return true; end if;
  select state into ov from public.access_overrides
    where student_id = p_student and lesson_id = p_lesson;
  if ov = 'locked' then return false; end if;
  if ov = 'open' then return true; end if;
  if public.has_subject_access(p_student, l.subject_id) then return true; end if;
  -- a lesson the teacher marked "free for everyone" is open to any signed-in student,
  -- unless the teacher locked the whole subject for this student. Everything else stays locked.
  if exists(select 1 from public.access_overrides
            where student_id = p_student and subject_id = l.subject_id and lesson_id is null and state = 'locked')
  then return false; end if;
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
  ('جامعة مصر للعلوم والتكنولوجيا','MUST'),
  ('جامعة القاهرة','Cairo'),
  ('جامعة عين شمس','Ain Shams'),
  ('جامعة حلوان','Helwan')) v(name, short)
where not exists (select 1 from public.universities);
