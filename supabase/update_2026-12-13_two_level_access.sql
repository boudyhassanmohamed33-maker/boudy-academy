-- BoUdy Academy update, Dec 13 2026: two-level access by email.
-- Run once in Supabase > SQL Editor on the live project. Safe to run again.
-- 1) a subject row can now be 'all' (subject and every lecture open); 'all' only on subject rows
alter table public.access_overrides drop constraint if exists access_overrides_state_check;
alter table public.access_overrides add constraint access_overrides_state_check check (state in ('open','locked','all'));
alter table public.access_overrides drop constraint if exists access_overrides_all_subject_only;
alter table public.access_overrides add constraint access_overrides_all_subject_only check (state <> 'all' or lesson_id is null);

-- 2) new access rules: entering a subject is one step, each lecture is a second step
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

-- 3) the server only (service_role) and signed-in users can call these; nothing else changes
grant execute on function public.has_subject_access(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_view_lesson(uuid, uuid) to authenticated, service_role;

-- these two answer questions about any student, so only the server and signed-in users may call them
revoke execute on function public.has_subject_access(uuid, uuid) from public, anon;
revoke execute on function public.can_view_lesson(uuid, uuid) from public, anon;
