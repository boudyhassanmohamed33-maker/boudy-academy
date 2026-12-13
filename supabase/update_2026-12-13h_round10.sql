-- BoUdy Academy, update 13h (round 10). Safe to run more than once. Run after 13g.
-- 1) tracks: 3rd preparatory, order of tracks, faculty and study year
-- 2) Thanaweya Amma and prep: English only
-- 3) new high school / prep accounts wait for the admin's approval; a university student can only move to another university
-- 4) lectures, reviews, books: several videos and PDFs each; reviews and lectures get a price and discount
-- 5) exams: pictures in questions, written answers as photos / PDF, model answer per question
-- 6) assistants' working hours; the admin team can also work in sales; referral codes, coupons, link visits

-- ============ 1) tracks ============
alter table public.universities drop constraint if exists universities_kind_check;
alter table public.universities add constraint universities_kind_check check (kind in ('school','prep','uni'));
alter table public.universities add column if not exists position int not null default 100;

insert into public.universities (name, short, kind, position)
select 'Third Preparatory', 'Prep 3', 'prep', 3
where not exists (select 1 from public.universities where kind = 'prep');

-- order: Misr University for Science and Technology, Thanaweya Amma, 3rd preparatory, then the other universities
update public.universities set position = 1 where kind = 'uni' and (name ilike 'Misr University for Science%' or short ilike 'MUST');
update public.universities set position = 2 where kind = 'school' and position = 100;
update public.universities set position = 3 where kind = 'prep' and position = 100;

alter table public.profiles drop constraint if exists profiles_staff_track_check;
alter table public.profiles add constraint profiles_staff_track_check check (staff_track is null or staff_track in ('school','prep','uni'));

-- faculty: cs | science | eng ; study year: sec1..sec3 (Thanaweya Amma), prep3 (preparatory), p / 1..4 (university; p = engineering preparatory year)
alter table public.profiles add column if not exists faculty text;
alter table public.profiles add column if not exists study_year text;
alter table public.profiles drop constraint if exists profiles_faculty_check;
alter table public.profiles add constraint profiles_faculty_check check (faculty is null or faculty in ('cs','science','eng'));
alter table public.profiles drop constraint if exists profiles_study_year_check;
alter table public.profiles add constraint profiles_study_year_check check (study_year is null or study_year in ('sec1','sec2','sec3','prep3','p','1','2','3','4'));
update public.profiles set study_year = case grade when 'Grade 1' then 'sec1' when 'Grade 2' then 'sec2' when 'Grade 3' then 'sec3' end
  where study_year is null and grade in ('Grade 1','Grade 2','Grade 3');

-- a course can be for one faculty and / or one study year (empty = everyone in the track)
alter table public.subjects add column if not exists faculty text;
alter table public.subjects add column if not exists level text;
alter table public.subjects drop constraint if exists subjects_faculty_check;
alter table public.subjects add constraint subjects_faculty_check check (faculty is null or faculty in ('cs','science','eng'));
alter table public.subjects drop constraint if exists subjects_level_check;
alter table public.subjects add constraint subjects_level_check check (level is null or level in ('sec1','sec2','sec3','prep3','p','1','2','3','4'));

-- ============ 2) Thanaweya Amma and preparatory: English only ============
-- the 12 other starter subjects are deleted only when nothing at all was added to them; otherwise they stay hidden
do $$
declare s record; c record; n bigint; used boolean;
begin
  for s in select sj.id from public.subjects sj join public.universities u on u.id = sj.university_id
           where u.kind = 'school' and not (sj.name ilike 'english%' or coalesce(sj.code,'') ilike 'eng') loop
    used := false;
    for c in select cl.relname tbl, a.attname col
             from pg_constraint k join pg_class cl on cl.oid = k.conrelid join pg_namespace ns on ns.oid = cl.relnamespace
             join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
             where k.contype = 'f' and k.confrelid = 'public.subjects'::regclass and ns.nspname = 'public'
               and cl.relname not in ('staff_subjects','access_overrides') loop
      execute format('select count(*) from public.%I where %I = $1', c.tbl, c.col) into n using s.id;
      if n > 0 then used := true; exit; end if;
    end loop;
    if used then
      update public.subjects set published = false where id = s.id;
    else
      delete from public.subjects where id = s.id;
    end if;
  end loop;
end $$;

-- English for Thanaweya Amma is shown to students; an English course for the 3rd preparatory year is added (same teacher)
update public.subjects sj set published = true from public.universities u
  where u.id = sj.university_id and u.kind = 'school' and (sj.name ilike 'english%' or coalesce(sj.code,'') ilike 'eng');
insert into public.subjects (university_id, teacher_id, name, code, color, published)
select pu.id, coalesce(e.teacher_id, (select id from public.profiles where role = 'admin' order by created_at limit 1)), 'English', 'ENG', '#1d4ed8', true
from public.universities pu
left join lateral (select sj.teacher_id from public.subjects sj join public.universities u on u.id = sj.university_id
                   where u.kind = 'school' and sj.name ilike 'english%' limit 1) e on true
where pu.kind = 'prep'
  and not exists (select 1 from public.subjects x where x.university_id = pu.id)
  and coalesce(e.teacher_id, (select id from public.profiles where role = 'admin' order by created_at limit 1)) is not null;

-- ============ 3) approval for high school and prep; moving between tracks ============
alter table public.profiles add column if not exists approval text not null default 'approved';
alter table public.profiles drop constraint if exists profiles_approval_check;
alter table public.profiles add constraint profiles_approval_check check (approval in ('pending','approved','rejected'));
-- where the student came from (a referral code from a shared link)
alter table public.profiles add column if not exists ref_code text;
alter table public.profiles drop constraint if exists profiles_ref_code_check;
alter table public.profiles add constraint profiles_ref_code_check check (ref_code is null or ref_code ~ '^[A-Z0-9]{3,16}$');

-- a student waiting for approval (or rejected) sees nothing of the courses
create or replace function public.me_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select not blocked and role <> 'sales' and (role <> 'student' or approval = 'approved')
    from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.student_ok(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select not blocked and (role <> 'student' or approval = 'approved') from public.profiles where id = p_student), false)
$$;

create or replace function public.has_subject_access(p_student uuid, p_subject uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare ov text;
begin
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  if not public.student_ok(p_student) then return false; end if;
  select state into ov from public.access_overrides
    where student_id = p_student and subject_id = p_subject and lesson_id is null;
  if ov = 'locked' then return false; end if;
  if ov in ('open','all') then return true; end if;
  return exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = p_subject and now() between starts_at and ends_at);
end $$;

create or replace function public.can_view_lesson(p_student uuid, p_lesson uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare l record; r text; lov text; sov text;
begin
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  select role into r from public.profiles where id = p_student and not blocked;
  if r is null then return false; end if;
  select * into l from public.lessons where id = p_lesson;
  if l is null then return false; end if;
  if r in ('teacher','admin') then return public.staff_has_subject(p_student, l.subject_id); end if;
  if r <> 'student' or not public.student_ok(p_student) then return false; end if;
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

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uni uuid;
  uk text;
  gp text := nullif(btrim(m->>'guardian_phone'), '');
  fac text := nullif(m->>'faculty', '');
  yr text := nullif(m->>'study_year', '');
  rc text := upper(nullif(btrim(m->>'ref_code'), ''));
begin
  begin uni := nullif(m->>'university_id','')::uuid; exception when others then uni := null; end;
  select kind into uk from public.universities where id = uni;
  if uk is null then uni := null; end if;
  if gp is not null and gp !~ '^01[0125][0-9]{8}$' then gp := null; end if;
  if fac is not null and (uk is distinct from 'uni' or fac not in ('cs','science','eng')) then fac := null; end if;
  if yr is not null and not (
       (uk = 'school' and yr in ('sec1','sec2','sec3'))
    or (uk = 'prep' and yr = 'prep3')
    or (uk = 'uni' and (yr in ('1','2','3','4') or (yr = 'p' and fac = 'eng')))) then yr := null; end if;
  if uk = 'prep' then yr := 'prep3'; end if;
  if rc is not null and rc !~ '^[A-Z0-9]{3,16}$' then rc := null; end if;
  insert into public.profiles (id, full_name, phone, email, role, university_id, guardian_name, guardian_phone, city, school_name, grade, lang,
                               faculty, study_year, approval, ref_code)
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
          case when m->>'lang' = 'ar' then 'ar' else 'en' end,
          fac, yr,
          case when uk in ('school','prep') then 'pending' else 'approved' end,
          rc);
  return new;
end $$;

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
    if new.approval is distinct from old.approval or new.ref_code is distinct from old.ref_code then raise exception 'not allowed'; end if;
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

-- ============ 4) lectures, reviews and books: any number of videos and PDFs ============
alter table public.lessons add column if not exists price numeric(10,2) not null default 0;
alter table public.lessons add column if not exists discount_on boolean not null default false;
alter table public.lessons add column if not exists discount_price numeric(10,2);
alter table public.lessons drop constraint if exists lessons_price_check;
alter table public.lessons add constraint lessons_price_check check (price >= 0 and (discount_price is null or discount_price >= 0));

alter table public.reviews add column if not exists price numeric(10,2) not null default 0;
alter table public.reviews add column if not exists discount_on boolean not null default false;
alter table public.reviews add column if not exists discount_price numeric(10,2);
alter table public.reviews add column if not exists free boolean not null default false;
alter table public.reviews add column if not exists position int not null default 1;
alter table public.reviews drop constraint if exists reviews_price_check;
alter table public.reviews add constraint reviews_price_check check (price >= 0 and (discount_price is null or discount_price >= 0));

create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references public.lessons(id) on delete cascade,
  review_id uuid references public.reviews(id) on delete cascade,
  material_id uuid references public.materials(id) on delete cascade,
  -- video | sheet (PDF) | solution_pdf | solution_video | questions (PDF) | answers (PDF)
  kind text not null check (kind in ('video','sheet','solution_pdf','solution_video','questions','answers')),
  title text check (title is null or char_length(title) <= 120),
  file_path text check (file_path is null or (file_path !~ '\.\.' and char_length(file_path) <= 300)),
  position int not null default 1,
  created_at timestamptz not null default now(),
  check (num_nonnulls(lesson_id, review_id, material_id) = 1)
);
create index if not exists content_items_lesson on public.content_items (lesson_id, position);
create index if not exists content_items_review on public.content_items (review_id, position);
create index if not exists content_items_material on public.content_items (material_id, position);
-- the YouTube / Google Drive link of each item: never readable by students (the server hands out the player)
create table if not exists public.content_item_links (
  item_id uuid primary key references public.content_items(id) on delete cascade,
  url text check (url is null or char_length(url) <= 500)
);
alter table public.content_items enable row level security;
alter table public.content_item_links enable row level security;

create or replace function public.content_item_subject(p_item uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(l.subject_id, r.subject_id, m.subject_id)
  from public.content_items i
  left join public.lessons l on l.id = i.lesson_id
  left join public.reviews r on r.id = i.review_id
  left join public.materials m on m.id = i.material_id
  where i.id = p_item
$$;

drop policy if exists ci_read on public.content_items;
drop policy if exists ci_write on public.content_items;
create policy ci_read on public.content_items for select to authenticated using (public.me_active() or public.is_manager());
create policy ci_write on public.content_items for all to authenticated
  using (public.owns_subject(coalesce((select subject_id from public.lessons where id = lesson_id),
                                      (select subject_id from public.reviews where id = review_id),
                                      (select subject_id from public.materials where id = material_id))))
  with check (public.owns_subject(coalesce((select subject_id from public.lessons where id = lesson_id),
                                           (select subject_id from public.reviews where id = review_id),
                                           (select subject_id from public.materials where id = material_id))));
drop policy if exists cil_staff on public.content_item_links;
create policy cil_staff on public.content_item_links for all to authenticated
  using (public.owns_subject(public.content_item_subject(item_id))) with check (public.owns_subject(public.content_item_subject(item_id)));
grant select, insert, update, delete on public.content_items, public.content_item_links to authenticated;

-- reviews are opened one by one for each student (after payment), or for everyone as free
create table if not exists public.review_access (
  student_id uuid not null references public.profiles(id) on delete cascade,
  review_id uuid not null references public.reviews(id) on delete cascade,
  state text not null check (state in ('open','free','locked')),
  created_at timestamptz not null default now(),
  primary key (student_id, review_id)
);
alter table public.review_access enable row level security;
drop policy if exists ra_read on public.review_access;
drop policy if exists ra_staff on public.review_access;
create policy ra_read on public.review_access for select to authenticated
  using (student_id = auth.uid() or public.owns_subject((select subject_id from public.reviews where id = review_id)) or public.is_manager());
create policy ra_staff on public.review_access for all to authenticated
  using (public.owns_subject((select subject_id from public.reviews where id = review_id)))
  with check (public.owns_subject((select subject_id from public.reviews where id = review_id)));
grant select, insert, update, delete on public.review_access to authenticated;

-- may this student open this review? (staff: their own courses)
create or replace function public.can_view_review(p_student uuid, p_review uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare rv record; r text; st text; sov text;
begin
  if auth.uid() is not null and auth.uid() <> p_student and not public.is_staff() then return false; end if;
  select role into r from public.profiles where id = p_student and not blocked;
  if r is null then return false; end if;
  select * into rv from public.reviews where id = p_review;
  if rv is null then return false; end if;
  if r in ('teacher','admin') then return public.staff_has_subject(p_student, rv.subject_id); end if;
  if r <> 'student' or not public.student_ok(p_student) then return false; end if;
  select state into st from public.review_access where student_id = p_student and review_id = p_review;
  if st = 'locked' then return false; end if;
  if st in ('open','free') or rv.free then return true; end if;
  select state into sov from public.access_overrides where student_id = p_student and subject_id = rv.subject_id and lesson_id is null;
  if sov = 'locked' then return false; end if;
  if sov = 'all' then return true; end if;
  return exists(select 1 from public.subscriptions
    where student_id = p_student and subject_id = rv.subject_id and now() between starts_at and ends_at);
end $$;

create or replace function public.can_view_item(p_student uuid, p_item uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare i record;
begin
  select * into i from public.content_items where id = p_item;
  if i is null then return false; end if;
  if i.lesson_id is not null then return public.can_view_lesson(p_student, i.lesson_id); end if;
  if i.review_id is not null then return public.can_view_review(p_student, i.review_id); end if;
  return public.has_subject_access(p_student, (select subject_id from public.materials where id = i.material_id))
      or exists (select 1 from public.profiles p where p.id = p_student and p.role in ('teacher','admin')
                 and public.staff_has_subject(p_student, (select subject_id from public.materials where id = i.material_id)));
end $$;

-- ============ 5) exams ============
alter table public.exam_questions add column if not exists image_path text;
alter table public.exam_questions drop constraint if exists exam_questions_image_path_check;
alter table public.exam_questions add constraint exam_questions_image_path_check
  check (image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$');
alter table public.exam_responses add column if not exists files text[];
alter table public.exam_responses drop constraint if exists exam_responses_files_check;
alter table public.exam_responses add constraint exam_responses_files_check check (files is null or cardinality(files) <= 10);

-- the model answer of each question: students see it only after the exam has ended for them
create table if not exists public.exam_explanations (
  question_id uuid primary key references public.exam_questions(id) on delete cascade,
  body text check (body is null or char_length(body) <= 4000),
  image_path text check (image_path is null or image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$')
);
alter table public.exam_explanations enable row level security;

-- has the exam ended for the signed-in student? (closing time passed, or no closing time and they handed in)
create or replace function public.exam_over_for_me(p_exam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.me_active() and exists (select 1 from public.exam_attempts a where a.exam_id = e.id and a.student_id = auth.uid() and a.status <> 'in_progress')
       and ((e.closes_at is not null and e.closes_at <= now()) or e.closes_at is null)
    from public.exams e where e.id = p_exam), false)
$$;

drop policy if exists exx_read on public.exam_explanations;
drop policy if exists exx_write on public.exam_explanations;
create policy exx_read on public.exam_explanations for select to authenticated using (
  public.grades_exam((select exam_id from public.exam_questions where id = question_id))
  or public.exam_over_for_me((select exam_id from public.exam_questions where id = question_id)));
create policy exx_write on public.exam_explanations for all to authenticated
  using (public.owns_exam((select exam_id from public.exam_questions where id = question_id)))
  with check (public.owns_exam((select exam_id from public.exam_questions where id = question_id)));
grant select, insert, update, delete on public.exam_explanations to authenticated;

-- pictures in questions (teachers upload; shown through short signed links) and students' answer photos / PDFs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-media', 'exam-media', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-answers', 'exam-answers', false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists exam_media_ins on storage.objects;
drop policy if exists exam_media_del on storage.objects;
create policy exam_media_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'exam-media' and public.owns_exam(((storage.foldername(name))[1])::uuid));
create policy exam_media_del on storage.objects for delete to authenticated using (
  bucket_id = 'exam-media' and public.owns_exam(((storage.foldername(name))[1])::uuid));
-- a student uploads only into <own id>/<own attempt that is still open>/...
drop policy if exists exam_ans_ins on storage.objects;
create policy exam_ans_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'exam-answers' and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.exam_attempts a where a.id::text = (storage.foldername(name))[2]
              and a.student_id = auth.uid() and a.status = 'in_progress'));

create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a record; q record; k int; v jsonb; ch int; ok boolean; auto numeric := 0; mx numeric := 0; essays int := 0; fl text[]; f text;
begin
  select * into a from public.exam_attempts where id = p_attempt for update;
  if a is null or a.student_id <> auth.uid() or not public.me_active() then raise exception 'not allowed'; end if;
  if a.status <> 'in_progress' then raise exception 'already submitted'; end if;
  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then raise exception 'bad answers'; end if;
  for q in select * from public.exam_questions where exam_id = a.exam_id loop
    mx := mx + q.points;
    v := coalesce(p_answers, '{}'::jsonb) -> q.id::text;
    if q.kind = 'mcq' then
      ch := null;
      begin ch := (v->>'choice')::int; exception when others then ch := null; end;
      if ch is not null and (ch < 0 or ch >= cardinality(q.choices)) then ch := null; end if;
      select correct into k from public.exam_keys where question_id = q.id;
      ok := ch is not null and k is not null and ch = k;
      if ok then auto := auto + q.points; end if;
      insert into public.exam_responses (attempt_id, question_id, choice, correct, points)
      values (a.id, q.id, ch, ok, case when ok then q.points else 0 end);
    else
      essays := essays + 1;
      fl := null;
      if jsonb_typeof(v->'files') = 'array' then
        for f in select jsonb_array_elements_text(v->'files') loop
          -- only files the student uploaded for this attempt
          if f like (auth.uid()::text || '/' || a.id::text || '/%') and f !~ '\.\.' and char_length(f) <= 200
             and exists (select 1 from storage.objects o where o.bucket_id = 'exam-answers' and o.name = f)
             and coalesce(cardinality(fl), 0) < 10 then
            fl := array_append(fl, f);
          end if;
        end loop;
      end if;
      insert into public.exam_responses (attempt_id, question_id, answer, files)
      values (a.id, q.id, nullif(left(btrim(coalesce(v->>'text', '')), 10000), ''), fl);
    end if;
  end loop;
  update public.exam_attempts set
    submitted_at = now(),
    late = (deadline is not null and now() > deadline + interval '2 minutes'),
    auto_score = auto, max_score = mx,
    status = case when essays = 0 then 'graded' else 'submitted' end,
    manual_score = case when essays = 0 then 0 else null end,
    total = case when essays = 0 then auto else null end,
    graded_at = case when essays = 0 then now() else null end
  where id = a.id;
  return jsonb_build_object('status', case when essays = 0 then 'graded' else 'submitted' end, 'auto', auto, 'max', mx);
end $$;

-- ============ 6) team: working hours, sales for the admin team, referral codes, coupons, link visits ============
-- shifts in Cairo time; minutes from midnight; no shifts at all = always on duty
create table if not exists public.staff_shifts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles(id) on delete cascade,
  dow int not null check (dow between 0 and 6),            -- 0 = Sunday
  start_min int not null check (start_min between 0 and 1439),
  end_min int not null check (end_min between 1 and 1440),
  check (end_min > start_min)
);
create index if not exists staff_shifts_staff on public.staff_shifts (staff_id, dow);
alter table public.staff_shifts enable row level security;
drop policy if exists sh_read on public.staff_shifts;
drop policy if exists sh_admin on public.staff_shifts;
create policy sh_read on public.staff_shifts for select to authenticated using (staff_id = auth.uid() or public.is_admin() or public.is_manager());
create policy sh_admin on public.staff_shifts for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.staff_shifts to authenticated;

create or replace function public.on_shift(p_staff uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.staff_shifts where staff_id = p_staff)
    or exists (select 1 from public.staff_shifts s
               where s.staff_id = p_staff
                 and s.dow = extract(dow from (now() at time zone 'Africa/Cairo'))::int
                 and (extract(hour from (now() at time zone 'Africa/Cairo')) * 60 + extract(minute from (now() at time zone 'Africa/Cairo')))::int
                     >= s.start_min
                 and (extract(hour from (now() at time zone 'Africa/Cairo')) * 60 + extract(minute from (now() at time zone 'Africa/Cairo')))::int
                     < s.end_min)
$$;

-- waiting questions alert only assistants who are on duty now (teachers and the admin always)
create or replace function public.staff_alerts()
returns table (waiting bigint, late bigint, oldest timestamptz, newest timestamptz)
language sql stable security definer set search_path = public as $$
  select count(*), count(*) filter (where c.waiting_since < now() - make_interval(mins => (select late_minutes from public.assistant_pay_rules where id))),
    min(c.waiting_since), max(c.waiting_since)
  from public.chats c
  where c.status = 'open' and c.waiting_since is not null and auth.uid() is not null
    and public.staff_can_chat(auth.uid(), c.subject_id)
    and (coalesce((select role from public.profiles where id = auth.uid()), '') <> 'assistant' or public.on_shift(auth.uid()))
    -- test students' questions only alert test team accounts, and the other way round
    and coalesce((select s.is_test from public.profiles s where s.id = c.student_id), false)
        = coalesce((select m.is_test from public.profiles m where m.id = auth.uid()), false)
$$;

-- the sales team, and the admin team (who also does sales)
create or replace function public.sales_member() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('sales','manager') and not blocked from public.profiles where id = auth.uid()), false)
$$;

drop policy if exists sg_read on public.sales_groups;
drop policy if exists sg_ins on public.sales_groups;
drop policy if exists sg_upd on public.sales_groups;
drop policy if exists sg_del on public.sales_groups;
create policy sg_read on public.sales_groups for select to authenticated using (public.sales_member() or public.is_admin());
create policy sg_ins on public.sales_groups for insert to authenticated with check ((public.sales_member() or public.is_admin()) and added_by = auth.uid());
create policy sg_upd on public.sales_groups for update to authenticated
  using ((public.sales_member() and added_by = auth.uid()) or public.is_admin()) with check ((public.sales_member() and added_by = auth.uid()) or public.is_admin());
create policy sg_del on public.sales_groups for delete to authenticated using ((public.sales_member() and added_by = auth.uid()) or public.is_admin());

drop policy if exists sc_read on public.sales_contacts;
drop policy if exists sc_ins on public.sales_contacts;
drop policy if exists sc_upd on public.sales_contacts;
drop policy if exists sc_del on public.sales_contacts;
create policy sc_read on public.sales_contacts for select to authenticated using (public.sales_member() or public.is_admin());
create policy sc_ins on public.sales_contacts for insert to authenticated with check ((public.sales_member() or public.is_admin()) and added_by = auth.uid());
create policy sc_upd on public.sales_contacts for update to authenticated
  using ((public.sales_member() and added_by = auth.uid()) or public.is_admin()) with check ((public.sales_member() and added_by = auth.uid()) or public.is_admin());
create policy sc_del on public.sales_contacts for delete to authenticated using ((public.sales_member() and added_by = auth.uid()) or public.is_admin());

drop policy if exists si_read on public.sales_ideas;
drop policy if exists si_ins on public.sales_ideas;
drop policy if exists si_del on public.sales_ideas;
create policy si_read on public.sales_ideas for select to authenticated using (public.sales_member() or public.is_admin());
create policy si_ins on public.sales_ideas for insert to authenticated
  with check ((public.sales_member() or public.is_admin()) and added_by = auth.uid() and status = 'new' and admin_comment is null and decided_at is null);
create policy si_del on public.sales_ideas for delete to authenticated
  using ((public.sales_member() and added_by = auth.uid() and status = 'new') or public.is_admin());

-- leads: the sales team follows up visitor questions (status and a note)
alter table public.inquiries add column if not exists lead_status text not null default 'new';
alter table public.inquiries drop constraint if exists inquiries_lead_status_check;
alter table public.inquiries add constraint inquiries_lead_status_check check (lead_status in ('new','contacted','interested','joined','not_interested'));
alter table public.inquiries add column if not exists ref_code text;
create or replace function public.set_lead(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.sales_member() or public.is_admin()) then raise exception 'not allowed'; end if;
  if p_status not in ('new','contacted','interested','joined','not_interested') then raise exception 'bad status'; end if;
  update public.inquiries set lead_status = p_status, note = nullif(left(btrim(coalesce(p_note,'')), 1000), '') where id = p_id;
end $$;
revoke all on function public.set_lead(uuid, text, text) from public, anon;
grant execute on function public.set_lead(uuid, text, text) to authenticated;

-- referral codes: each sales member shares links with their own code
create table if not exists public.referral_codes (
  code text primary key check (code ~ '^[A-Z0-9]{3,16}$'),
  owner_id uuid references public.profiles(id) on delete set null default auth.uid(),
  label text check (label is null or char_length(label) <= 80),
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;
drop policy if exists rc_read on public.referral_codes;
drop policy if exists rc_ins on public.referral_codes;
drop policy if exists rc_del on public.referral_codes;
create policy rc_read on public.referral_codes for select to authenticated using (public.sales_member() or public.is_admin());
create policy rc_ins on public.referral_codes for insert to authenticated with check ((public.sales_member() or public.is_admin()) and owner_id = auth.uid());
create policy rc_del on public.referral_codes for delete to authenticated using ((public.sales_member() and owner_id = auth.uid()) or public.is_admin());
grant select, insert, delete on public.referral_codes to authenticated;

-- coupons: written in the WhatsApp message; the admin applies the discount by hand when the student pays
create table if not exists public.coupons (
  code text primary key check (code ~ '^[A-Z0-9]{3,16}$'),
  percent int check (percent is null or percent between 1 and 90),
  amount numeric(10,2) check (amount is null or amount > 0),
  subject_id uuid references public.subjects(id) on delete cascade,
  expires_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0 check (uses >= 0),
  active boolean not null default true,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (num_nonnulls(percent, amount) = 1)
);
alter table public.coupons enable row level security;
drop policy if exists cp_read on public.coupons;
drop policy if exists cp_admin on public.coupons;
create policy cp_read on public.coupons for select to authenticated using (public.sales_member() or public.is_admin());
create policy cp_admin on public.coupons for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.coupons to authenticated;

-- visits from shared links (written only by the server; no names, no addresses)
create table if not exists public.link_visits (
  id bigint generated always as identity primary key,
  ref_code text check (ref_code is null or ref_code ~ '^[A-Z0-9]{3,16}$'),
  utm_source text check (utm_source is null or char_length(utm_source) <= 40),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) <= 60),
  path text check (path is null or char_length(path) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists link_visits_created on public.link_visits (created_at desc);
alter table public.link_visits enable row level security;
drop policy if exists lv_read on public.link_visits;
create policy lv_read on public.link_visits for select to authenticated using (public.sales_member() or public.is_admin());
revoke all on public.link_visits from anon, authenticated;
grant select on public.link_visits to authenticated;

-- numbers per code / campaign: visits and new accounts
create or replace function public.campaign_stats(p_from timestamptz)
returns table (ref_code text, utm_campaign text, visits bigint, signups bigint)
language sql stable security definer set search_path = public as $$
  with v as (select coalesce(ref_code, '') rc, coalesce(utm_campaign, '') cp, count(*) n from public.link_visits
             where created_at >= p_from group by 1, 2),
       s as (select coalesce(ref_code, '') rc, count(*) n from public.profiles
             where role = 'student' and ref_code is not null and created_at >= p_from group by 1)
  select nullif(v.rc, ''), nullif(v.cp, ''), v.n, coalesce((select s.n from s where s.rc = v.rc and v.rc <> ''), 0)
  from v
  where public.sales_member() or public.is_admin()
  union all
  select s.rc, null, 0, s.n from s where not exists (select 1 from v where v.rc = s.rc) and (public.sales_member() or public.is_admin())
$$;
revoke all on function public.campaign_stats(timestamptz) from public, anon;
grant execute on function public.campaign_stats(timestamptz) to authenticated;

grant execute on function public.can_view_review(uuid, uuid), public.can_view_item(uuid, uuid), public.content_item_subject(uuid),
  public.exam_over_for_me(uuid), public.on_shift(uuid), public.sales_member(), public.student_ok(uuid) to authenticated;

-- the admin team can also answer visitor questions (they may do sales work)
create or replace function public.answer_inquiry(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.sales_member()) then raise exception 'not allowed'; end if;
  if p_status not in ('new','answered','closed') then raise exception 'bad status'; end if;
  update public.inquiries set status = p_status,
    note = nullif(left(btrim(coalesce(p_note,'')), 1000), ''),
    answered_by = case when p_status = 'new' then null else auth.uid() end,
    answered_at = case when p_status = 'new' then null else now() end
  where id = p_id;
end $$;
