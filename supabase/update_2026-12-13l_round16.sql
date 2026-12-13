-- ===== update 2026-12-13l (round 16): a student's mobile number only has to be unique among real students =====
-- Before: one rule said a phone number may appear only once in ALL profiles (team and test accounts included),
-- so a new student whose number was also saved on a team or test account could never sign up.
-- After: the number must be unique among real (non-test) student accounts only.
-- Safe to run more than once.

-- 1) drop the old "unique across everyone" rule on profiles.phone (whatever its name)
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
    where con.conrelid = 'public.profiles'::regclass and con.contype = 'u'
      and a.attname = 'phone' and array_length(con.conkey, 1) = 1
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;

-- 2) the new rule: unique among real student accounts (skipped with a notice if two students already share a number)
do $$
begin
  if exists (
    select phone from public.profiles
    where role = 'student' and not coalesce(is_test, false) and phone is not null
    group by phone having count(*) > 1
  ) then
    raise notice 'Two real student accounts share a phone number; the student-only rule was not added.';
  else
    create unique index if not exists profiles_student_phone on public.profiles (phone)
      where role = 'student' and not is_test and phone is not null;
  end if;
end $$;

-- 3) keep sign-in by phone quick
create index if not exists profiles_phone_idx on public.profiles (phone);
