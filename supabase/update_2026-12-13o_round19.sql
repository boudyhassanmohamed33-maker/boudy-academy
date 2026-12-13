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
