-- BoUdy Academy update, 13 Dec 2026 (round 8): student code welcome, admin test accounts, course covers
-- Run once in Supabase (SQL Editor, New query, paste all, Run) after 13f. Safe to run twice.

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
