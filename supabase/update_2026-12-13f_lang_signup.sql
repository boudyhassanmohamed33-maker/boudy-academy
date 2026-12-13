-- BoUdy Academy update 13 Dec (f): language choice on the profile, and the new sign-up fields.
-- Run after update_2026-12-13e_round6.sql. Safe to run twice.

alter table public.profiles add column if not exists lang text not null default 'en';
alter table public.profiles drop constraint if exists profiles_lang_check;
alter table public.profiles add constraint profiles_lang_check check (lang in ('en','ar'));

-- a new account keeps what the sign-up form sent (city, school or faculty, grade, language)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uni uuid;
  gp text := nullif(btrim(m->>'guardian_phone'), '');
begin
  begin uni := nullif(m->>'university_id','')::uuid; exception when others then uni := null; end;
  if uni is not null and not exists (select 1 from public.universities where id = uni) then uni := null; end if;
  if gp is not null and gp !~ '^01[0125][0-9]{8}$' then gp := null; end if;
  insert into public.profiles (id, full_name, phone, email, role, university_id, guardian_name, guardian_phone, city, school_name, grade, lang)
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
          case when m->>'lang' = 'ar' then 'ar' else 'en' end);
  return new;
end $$;

-- ---------------------------------------------------------------
-- Questions from visitors (students or parents with no account yet)
-- The site saves them through submit_inquiry (server only, with limits).
-- The admin and the sales team read and answer them; the admin team (manager) reads.
create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  asker text not null default 'student' check (asker in ('student','parent')),
  phone text not null check (phone ~ '^01[0125][0-9]{8}$'),
  email text check (email is null or char_length(email) <= 120),
  question text not null check (char_length(question) between 5 and 1500),
  lang text not null default 'en' check (lang in ('en','ar')),
  status text not null default 'new' check (status in ('new','answered','closed')),
  note text check (note is null or char_length(note) <= 1000),
  ip_hash text,
  answered_by uuid references public.profiles(id) on delete set null,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists inquiries_created on public.inquiries (created_at desc);
create index if not exists inquiries_phone on public.inquiries (phone, created_at desc);
create index if not exists inquiries_ip on public.inquiries (ip_hash, created_at desc);
alter table public.inquiries enable row level security;
drop policy if exists inq_read on public.inquiries;
drop policy if exists inq_del on public.inquiries;
create policy inq_read on public.inquiries for select to authenticated
  using (public.is_admin() or public.is_manager() or public.is_sales());
create policy inq_del on public.inquiries for delete to authenticated using (public.is_admin());
revoke all on public.inquiries from anon;
grant select, delete on public.inquiries to authenticated;

-- Saves one question. Limits: 3 per mobile number and 5 per connection each hour, 300 a day in total.
create or replace function public.submit_inquiry(p_name text, p_asker text, p_phone text, p_email text, p_question text, p_lang text, p_ip text)
returns text language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.inquiries where phone = p_phone and created_at > now() - interval '1 hour') >= 3 then return 'limit'; end if;
  if p_ip is not null and (select count(*) from public.inquiries where ip_hash = p_ip and created_at > now() - interval '1 hour') >= 5 then return 'limit'; end if;
  if (select count(*) from public.inquiries where created_at > now() - interval '1 day') >= 300 then return 'busy'; end if;
  insert into public.inquiries (name, asker, phone, email, question, lang, ip_hash)
  values (left(btrim(p_name), 80), case when p_asker = 'parent' then 'parent' else 'student' end, p_phone,
          nullif(left(lower(btrim(coalesce(p_email,''))), 120), ''), left(btrim(p_question), 1500),
          case when p_lang = 'ar' then 'ar' else 'en' end, p_ip);
  return 'ok';
end $$;
revoke all on function public.submit_inquiry(text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_inquiry(text,text,text,text,text,text,text) to service_role;

-- The admin or sales marks a question answered or closed and keeps a note.
create or replace function public.answer_inquiry(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_sales()) then raise exception 'not allowed'; end if;
  if p_status not in ('new','answered','closed') then raise exception 'bad status'; end if;
  update public.inquiries set status = p_status,
    note = nullif(left(btrim(coalesce(p_note,'')), 1000), ''),
    answered_by = case when p_status = 'new' then null else auth.uid() end,
    answered_at = case when p_status = 'new' then null else now() end
  where id = p_id;
end $$;
revoke all on function public.answer_inquiry(uuid,text,text) from public, anon;
grant execute on function public.answer_inquiry(uuid,text,text) to authenticated;
