-- BoUdy Academy, update 13i (round 11). Safe to run more than once. Run after 13h.
-- 1) Thanaweya Amma: an English course for each year (1st, 2nd and 3rd secondary). More courses can be added later.
-- 2) A student can only set a study year that fits their own track.

-- ============ 1) English for 1st, 2nd and 3rd secondary ============
-- The English course made earlier for all of Thanaweya Amma becomes 3rd secondary when nothing was added to it yet.
-- If lessons or other content were already added to it, it is left for every year and no new ones are made
-- (the admin can set its year from the course's Edit page).
do $$
declare
  sch uuid;
  base record;
  c record;
  n bigint;
  used boolean := false;
  y text;
  ylabel text;
begin
  select id into sch from public.universities where kind = 'school' order by position limit 1;
  if sch is null then return; end if;
  select * into base from public.subjects
    where university_id = sch and (name ilike 'english%' or coalesce(code,'') ilike 'eng') and level is null
    order by created_at limit 1;
  if base.id is not null then
    for c in select cl.relname tbl, a.attname col
             from pg_constraint k join pg_class cl on cl.oid = k.conrelid join pg_namespace ns on ns.oid = cl.relnamespace
             join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
             where k.contype = 'f' and k.confrelid = 'public.subjects'::regclass and ns.nspname = 'public'
               and cl.relname not in ('staff_subjects','access_overrides') loop
      execute format('select count(*) from public.%I where %I = $1', c.tbl, c.col) into n using base.id;
      if n > 0 then used := true; exit; end if;
    end loop;
    if used then return; end if;
    update public.subjects set level = 'sec3', name = 'English' where id = base.id;
  end if;
  -- the teacher and the colour come from an existing English course, else the admin
  select * into base from public.subjects
    where university_id = sch and (name ilike 'english%' or coalesce(code,'') ilike 'eng')
    order by created_at limit 1;
  foreach y in array array['sec1','sec2','sec3'] loop
    if not exists (select 1 from public.subjects where university_id = sch and level = y
                   and (name ilike 'english%' or coalesce(code,'') ilike 'eng')) then
      insert into public.subjects (university_id, teacher_id, name, code, color, published, level)
      select sch, coalesce(base.teacher_id, (select id from public.profiles where role = 'admin' order by created_at limit 1)),
             'English', 'ENG', coalesce(base.color, '#1d4ed8'), true, y
      where coalesce(base.teacher_id, (select id from public.profiles where role = 'admin' order by created_at limit 1)) is not null;
    end if;
  end loop;
  -- whoever works on one Thanaweya Amma English course works on all three
  insert into public.staff_subjects (staff_id, subject_id)
  select distinct ss.staff_id, e.id
  from public.staff_subjects ss
  join public.subjects o on o.id = ss.subject_id and o.university_id = sch and (o.name ilike 'english%' or coalesce(o.code,'') ilike 'eng')
  join public.subjects e on e.university_id = sch and e.level in ('sec1','sec2','sec3') and (e.name ilike 'english%' or coalesce(e.code,'') ilike 'eng')
  on conflict do nothing;
end $$;

-- ============ 2) study year must fit the student's track ============
create or replace function public.check_study_year() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if new.study_year is null or (tg_op = 'UPDATE' and new.study_year is not distinct from old.study_year
                                and new.university_id is not distinct from old.university_id
                                and new.faculty is not distinct from old.faculty) then
    return new;
  end if;
  if new.role <> 'student' then return new; end if;
  select kind into k from public.universities where id = new.university_id;
  if not coalesce((k = 'school' and new.study_year in ('sec1','sec2','sec3'))
       or (k = 'prep' and new.study_year = 'prep3')
       or (k = 'uni' and (new.study_year in ('1','2','3','4') or (new.study_year = 'p' and coalesce(new.faculty, '') = 'eng'))), false) then
    -- a year that does not fit is cleared (faculty and year are optional at university)
    new.study_year := case when k = 'prep' then 'prep3' else null end;
  end if;
  return new;
end $$;
drop trigger if exists profiles_study_year on public.profiles;
create trigger profiles_study_year before insert or update on public.profiles
  for each row execute function public.check_study_year();

-- ============ 3) the admin assistant can approve or decline a school / prep sign-up after calling them ============
-- the admin assistant can change approval (only that) on a student's profile
create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare ok_kind text; nk_kind text;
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
    -- the admin assistant (manager) may approve or decline a waiting student too
    if (new.approval is distinct from old.approval and not (public.is_manager() and old.role = 'student'))
       or new.ref_code is distinct from old.ref_code then raise exception 'not allowed'; end if;
    -- the welcome card with the student code: a student may only mark it as seen, never bring it back
    if new.code_seen is distinct from old.code_seen and not new.code_seen then raise exception 'not allowed'; end if;
    if new.removed_at is distinct from old.removed_at or new.removed_was_blocked is distinct from old.removed_was_blocked then raise exception 'not allowed'; end if;
    if new.avatar_path is distinct from old.avatar_path and new.avatar_path is not null
       and (new.avatar_path not like (new.id::text || '/%') or new.avatar_path like '%..%') then
      raise exception 'not allowed';
    end if;
    -- moving to another track: a university student only to another university; high school and prep stay where the admin approved them
    if new.university_id is distinct from old.university_id and old.university_id is not null then
      select kind into ok_kind from public.universities where id = old.university_id;
      select kind into nk_kind from public.universities where id = new.university_id;
      if not (ok_kind = 'uni' and nk_kind = 'uni') then raise exception 'not allowed'; end if;
    end if;
    if new.faculty is distinct from old.faculty and new.faculty is not null
       and coalesce((select kind from public.universities where id = new.university_id), '') <> 'uni' then raise exception 'not allowed'; end if;
  end if;
  if new.student_code is null then new.student_code := coalesce(old.student_code, public.gen_student_code()); end if;
  -- the admin cannot lock themselves out by mistake
  if auth.uid() is not null and new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or new.blocked) then
    raise exception 'not allowed';
  end if;
  return new;
end $$;

create or replace function public.decide_signup(p_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_manager()) then raise exception 'not allowed'; end if;
  if p_to not in ('approved','rejected') then raise exception 'bad value'; end if;
  update public.profiles set approval = p_to where id = p_id and role = 'student';
end $$;
revoke all on function public.decide_signup(uuid, text) from public, anon;
grant execute on function public.decide_signup(uuid, text) to authenticated;
