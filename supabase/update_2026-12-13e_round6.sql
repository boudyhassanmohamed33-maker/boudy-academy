-- ================================================================
-- Round 6: admin team (changes wait for the admin's approval), sales team,
-- per-member permissions for the science team, time active, lesson watch counts,
-- student codes, device limit, fees paid / remaining, course discounts, support numbers.
-- Run AFTER update_2026-12-13d_exams_team.sql. Safe to run more than once.
-- ================================================================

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
