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
