-- BoUdy Academy, update 15y (round 29). Safe to run more than once. Run after 15x (round 28).
-- 1) "Request to open this course" opens a support chat with the academy about that course
--    (the request also reaches «طلبات فتح الكورسات» as before). The student can write in that chat
--    while the course is still locked.
-- 2) Contest signup for students with no course: paid game entry is switched on once (the admin can still turn it off).

-- ============ 1) the course-request chat ============
alter table public.chats add column if not exists purpose text;
alter table public.chats add column if not exists request_id uuid references public.access_requests(id) on delete set null;
alter table public.chats drop constraint if exists chats_purpose_check;
alter table public.chats add constraint chats_purpose_check check (purpose is null or purpose = 'open_request');

-- the student taps "Request to open this course": the request (as before) + one open chat about it.
-- Asking again returns the same open chat. Returns {chat, request, fresh}.
create or replace function public.open_course_request(p_subject uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me record; s record; rid uuid; cid uuid; fresh boolean := false;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role <> 'student' or not public.me_active() then raise exception 'not allowed'; end if;
  select id, name into s from public.subjects where id = p_subject and published;
  if s.id is null then raise exception 'no such course'; end if;
  rid := public.request_access(p_subject, null, null);
  select id into cid from public.chats
    where student_id = auth.uid() and subject_id = p_subject and purpose = 'open_request' and status = 'open'
    order by created_at desc limit 1;
  if cid is null then
    insert into public.chats (student_id, subject_id, title, purpose, request_id)
      values (auth.uid(), p_subject, left('طلب فتح الكورس: ' || s.name, 80), 'open_request', rid)
      returning id into cid;
    insert into public.chat_messages (chat_id, sender_id, kind, body)
      values (cid, auth.uid(), 'text', left('أرغب في فتح كورس ' || s.name || '.'
        || case when coalesce(me.student_code, '') <> '' then ' كود الطالب: ' || me.student_code else '' end, 2000));
    fresh := true;
  else
    update public.chats set request_id = rid where id = cid and request_id is distinct from rid;
  end if;
  return jsonb_build_object('chat', cid, 'request', rid, 'fresh', fresh);
end $$;
revoke execute on function public.open_course_request(uuid) from public, anon;
grant execute on function public.open_course_request(uuid) to authenticated;

-- the student may write in their own open course-request chat even though the course is locked
create or replace function public.can_post_chat(p_chat uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.status = 'open' and (
      (c.student_id = auth.uid() and (public.student_can_chat(auth.uid(), c.subject_id)
         or (c.purpose = 'open_request' and public.me_active())))
      or (public.staff_can_chat(auth.uid(), c.subject_id) and public.chat_visible_to_staff(auth.uid(), c.id)))
    from public.chats c where c.id = p_chat), false)
$$;
revoke execute on function public.can_post_chat(uuid) from public, anon;
grant execute on function public.can_post_chat(uuid) to authenticated, service_role;

-- ============ 2) contest signup on for students with no course (once) ============
alter table public.fun_settings add column if not exists quest_pass_r29 boolean not null default false;
update public.fun_settings set quest_pass_on = true, quest_pass_r29 = true where id and not quest_pass_r29;
notify pgrst, 'reload schema';
