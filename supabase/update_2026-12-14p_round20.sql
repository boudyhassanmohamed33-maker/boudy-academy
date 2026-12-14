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
