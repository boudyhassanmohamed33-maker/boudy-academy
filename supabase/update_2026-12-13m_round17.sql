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
