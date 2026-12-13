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
