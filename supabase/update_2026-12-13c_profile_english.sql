-- ================================================================
-- Student profile (photo, guardian phone, details) and English names
-- Safe to run more than once.
-- ================================================================

-- ============ 1) profile details ============
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles add column if not exists guardian_name text;
alter table public.profiles add column if not exists guardian_phone text;
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists school_name text;
alter table public.profiles add column if not exists grade text;
alter table public.profiles drop constraint if exists profiles_guardian_phone_check;
alter table public.profiles add constraint profiles_guardian_phone_check
  check (guardian_phone is null or guardian_phone ~ '^01[0125][0-9]{8}$');
alter table public.profiles drop constraint if exists profiles_details_len;
alter table public.profiles add constraint profiles_details_len check (
  coalesce(char_length(guardian_name),0) <= 80 and coalesce(char_length(city),0) <= 60
  and coalesce(char_length(school_name),0) <= 120 and coalesce(char_length(grade),0) <= 40);

-- new accounts: keep the chosen track / university and the guardian details from the sign-up form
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
  insert into public.profiles (id, full_name, phone, email, role, university_id, guardian_name, guardian_phone)
  values (new.id,
          left(coalesce(m->>'full_name',''), 80),
          nullif(m->>'phone',''),
          lower(new.email),
          'student',
          uni,
          nullif(left(btrim(coalesce(m->>'guardian_name','')), 80), ''),
          gp);
  return new;
end $$;

-- only the admin changes roles, bans, email and staff track.
-- a student may add a phone once (if it is empty) and may only point the photo at a file in their own folder
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then raise exception 'not allowed'; end if;
    if new.blocked is distinct from old.blocked then raise exception 'not allowed'; end if;
    if new.phone is distinct from old.phone and old.phone is not null then raise exception 'not allowed'; end if;
    if new.email is distinct from old.email then raise exception 'not allowed'; end if;
    if new.staff_track is distinct from old.staff_track then raise exception 'not allowed'; end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and (new.avatar_path not like (new.id::text || '/%') or new.avatar_path like '%..%') then
      raise exception 'not allowed';
    end if;
  end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

-- ============ 2) profile photos: private bucket, each user writes only in their own folder ============
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatar_ins on storage.objects;
drop policy if exists avatar_del on storage.objects;
create policy avatar_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text and public.me_active());
create policy avatar_del on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============ 3) English names for the starter rows (only rows still carrying the original Arabic name) ============
update public.universities set name = 'Thanaweya Amma' where kind = 'school' and name = 'ثانوية عامة';
update public.universities set name = 'Misr University for Science and Technology' where name = 'جامعة مصر للعلوم والتكنولوجيا';
update public.universities set name = 'Cairo University' where name = 'جامعة القاهرة';
update public.universities set name = 'Ain Shams University' where name = 'جامعة عين شمس';
update public.universities set name = 'Helwan University' where name = 'جامعة حلوان';

-- ============ 4) rights ============
grant all on public.profiles to authenticated, service_role;
grant execute on function public.protect_profile() to authenticated, service_role;
