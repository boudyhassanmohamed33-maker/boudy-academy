-- round 26: teachers are paid by a share of what students pay, and the admin decides per teacher
-- who takes the money from students (the teacher himself, or the academy).
-- Run after update_2026-12-15u_round25.sql. Safe to run twice.

-- ============ 1) per-teacher terms ============
-- collects_self = the teacher takes the money from his students and opens his own courses and lectures for them.
--   Off (the default): only the admin (and the admin team, through the admin) opens his courses, the academy takes the money.
-- settle_on = the date the admin set for the next transfer; pay_to = where the teacher sends the academy's share.
-- The academy's percentage stays in revenue_shares (teacher_percent = 100 - academy percent).
create table if not exists public.teacher_terms (
  staff_id uuid primary key references public.profiles(id) on delete cascade,
  collects_self boolean not null default false,
  settle_on date,
  pay_to text check (pay_to is null or char_length(pay_to) <= 200),
  updated_by uuid references public.profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.teacher_terms enable row level security;
drop policy if exists tt_read on public.teacher_terms;
drop policy if exists tt_write on public.teacher_terms;
create policy tt_read on public.teacher_terms for select to authenticated using (public.is_admin() or staff_id = auth.uid());
create policy tt_write on public.teacher_terms for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.teacher_terms from anon;
grant select, insert, update, delete on public.teacher_terms to authenticated;
grant all on public.teacher_terms to service_role;

-- ============ 2) who may open or lock a course, a lecture or a review for a student ============
-- the admin: every course; a teacher: his own courses, only when he takes the money himself
create or replace function public.staff_can_open(p_staff uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case
      when p.blocked then false
      when p.role = 'admin' then true
      when p.role = 'teacher' then public.staff_has_subject(p_staff, p_subject)
        and exists (select 1 from public.teacher_terms tt where tt.staff_id = p_staff and tt.collects_self)
      else false end
    from public.profiles p where p.id = p_staff), false)
$$;
create or replace function public.can_open_access(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.staff_can_open(auth.uid(), sid)
$$;
revoke execute on function public.staff_can_open(uuid, uuid) from public, anon;
revoke execute on function public.can_open_access(uuid) from public, anon;
grant execute on function public.staff_can_open(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_open_access(uuid) to authenticated, service_role;

drop policy if exists ov_staff on public.access_overrides;
create policy ov_staff on public.access_overrides for all to authenticated
  using (public.can_open_access(subject_id))
  with check (public.can_open_access(subject_id)
    and (lesson_id is null or exists(select 1 from public.lessons l where l.id = lesson_id and l.subject_id = access_overrides.subject_id)));

drop policy if exists ra_staff on public.review_access;
create policy ra_staff on public.review_access for all to authenticated
  using (public.can_open_access((select subject_id from public.reviews where id = review_id)))
  with check (public.can_open_access((select subject_id from public.reviews where id = review_id)));

-- a student's request: the teacher may approve it only when he takes the money himself
create or replace function public.set_access_request(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare q record; sv text;
begin
  select * into q from public.access_requests where id = p_id;
  if q is null then raise exception 'not found'; end if;
  if p_status not in ('new','contacted','approved','declined') then raise exception 'bad status'; end if;
  if p_status in ('approved','declined') then
    if not (public.is_admin() or public.can_open_access(q.subject_id)) then raise exception 'not allowed'; end if;
  else
    if not (public.is_admin() or public.is_manager() or public.owns_subject(q.subject_id)) then raise exception 'not allowed'; end if;
  end if;
  if p_status = 'approved' then
    select state into sv from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id is null;
    if sv is null or sv = 'locked' then
      delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id is null;
      insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, null, 'open');
    end if;
    if q.lesson_id is not null then
      delete from public.access_overrides where student_id = q.student_id and subject_id = q.subject_id and lesson_id = q.lesson_id;
      insert into public.access_overrides (student_id, subject_id, lesson_id, state) values (q.student_id, q.subject_id, q.lesson_id, 'open');
    end if;
    if q.review_id is not null then
      insert into public.review_access (student_id, review_id, state) values (q.student_id, q.review_id, 'open')
        on conflict (student_id, review_id) do update set state = 'open';
    end if;
  end if;
  update public.access_requests set
    status = p_status,
    note = case when p_note is null then note else nullif(left(btrim(p_note), 1000), '') end,
    contacted_by = case when p_status = 'contacted' then auth.uid() when p_status = 'new' then null else contacted_by end,
    contacted_at = case when p_status = 'contacted' then now() when p_status = 'new' then null else contacted_at end,
    decided_by = case when p_status in ('approved','declined') then auth.uid() else null end,
    decided_at = case when p_status in ('approved','declined') then now() else null end
  where id = p_id;
end $$;
revoke execute on function public.set_access_request(uuid, text, text) from public, anon;
grant execute on function public.set_access_request(uuid, text, text) to authenticated;

-- ============ 3) every paid opening is written down once, with its price ============
-- course = all lectures of a course (the course price, or the lectures' prices when the course has none);
-- lesson = one lecture; review = one review. Entering a course alone, free items and test students are not written.
-- collector = who took the money: the teacher (he opened it himself) or the academy (the admin opened it).
create table if not exists public.access_sales (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.profiles(id) on delete set null,
  subject_id uuid references public.subjects(id) on delete set null,
  item_kind text not null check (item_kind in ('course','lesson','review')),
  item_id uuid not null,
  title text,
  teacher_id uuid references public.profiles(id) on delete set null,
  price numeric(10,2) not null check (price >= 0 and price <= 1000000),
  teacher_percent numeric(5,2) not null check (teacher_percent >= 0 and teacher_percent <= 100),
  collector text not null check (collector in ('teacher','academy')),
  opened_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_by uuid references public.profiles(id) on delete set null,
  edited_at timestamptz,
  constraint access_sales_once unique (student_id, item_kind, item_id)
);
create index if not exists access_sales_teacher on public.access_sales (teacher_id, created_at desc);
alter table public.access_sales enable row level security;
drop policy if exists as_read on public.access_sales;
drop policy if exists as_delete on public.access_sales;
create policy as_read on public.access_sales for select to authenticated using (public.is_admin() or teacher_id = auth.uid());
create policy as_delete on public.access_sales for delete to authenticated using (public.is_admin());
revoke all on public.access_sales from anon;
grant select, delete on public.access_sales to authenticated;
grant all on public.access_sales to service_role;

-- the teacher's percentage now: course > teacher > academy default > 70
create or replace function public.teacher_percent_now(p_teacher uuid, p_subject uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select teacher_percent from public.revenue_shares where subject_id = p_subject and staff_id is null),
    (select teacher_percent from public.revenue_shares where staff_id = p_teacher and subject_id is null),
    (select teacher_percent from public.revenue_shares where staff_id is null and subject_id is null),
    70)
$$;
revoke execute on function public.teacher_percent_now(uuid, uuid) from public, anon;
grant execute on function public.teacher_percent_now(uuid, uuid) to authenticated, service_role;

create or replace function public.record_access_sale(p_student uuid, p_subject uuid, p_kind text, p_item uuid, p_title text, p_price numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_role text; v_teacher uuid; v_coll text;
begin
  if p_price is null or p_price <= 0 then return; end if;
  -- only openings by the admin or a teacher (not codes, not the system)
  select role into v_role from public.profiles where id = auth.uid() and not blocked;
  if v_role is null or v_role not in ('admin','teacher') then return; end if;
  if exists (select 1 from public.profiles where id = p_student and (is_test or role <> 'student')) then return; end if;
  if v_role = 'teacher' then
    v_teacher := auth.uid(); v_coll := 'teacher';
  else
    v_coll := 'academy';
    select s.teacher_id into v_teacher from public.subjects s join public.profiles p on p.id = s.teacher_id and p.role = 'teacher'
      where s.id = p_subject;
    if v_teacher is null then
      select ss.staff_id into v_teacher from public.staff_subjects ss join public.profiles p on p.id = ss.staff_id and p.role = 'teacher'
        where ss.subject_id = p_subject order by ss.created_at, ss.staff_id limit 1;
    end if;
  end if;
  if v_teacher is null then return; end if; -- a course of the academy itself: nothing to share
  insert into public.access_sales (student_id, subject_id, item_kind, item_id, title, teacher_id, price, teacher_percent, collector, opened_by)
    values (p_student, p_subject, p_kind, p_item, left(p_title, 200), v_teacher, round(p_price, 2),
            public.teacher_percent_now(v_teacher, p_subject), v_coll, auth.uid())
    on conflict on constraint access_sales_once do nothing;
end $$;
revoke execute on function public.record_access_sale(uuid, uuid, text, uuid, text, numeric) from public, anon, authenticated;

create or replace function public.access_sale_ov() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record; l record; v numeric;
begin
  if tg_op = 'UPDATE' and old.state = new.state then return null; end if;
  if new.lesson_id is null and new.state = 'all' then
    select id, name, month_price, discount_on, discount_price into s from public.subjects where id = new.subject_id;
    if s.id is null then return null; end if;
    v := case when s.discount_on and s.discount_price is not null and s.discount_price < s.month_price then s.discount_price else s.month_price end;
    if coalesce(v, 0) <= 0 then
      select coalesce(sum(case when discount_on and discount_price is not null and discount_price < price then discount_price else price end), 0)
        into v from public.lessons where subject_id = new.subject_id and not free_preview;
    end if;
    perform public.record_access_sale(new.student_id, new.subject_id, 'course', new.subject_id, s.name, v);
  elsif new.lesson_id is not null and new.state = 'open' then
    select id, title, price, discount_on, discount_price, free_preview into l from public.lessons where id = new.lesson_id;
    if l.id is null or l.free_preview then return null; end if;
    v := case when l.discount_on and l.discount_price is not null and l.discount_price < l.price then l.discount_price else l.price end;
    perform public.record_access_sale(new.student_id, new.subject_id, 'lesson', new.lesson_id, l.title, v);
  end if;
  return null;
end $$;
drop trigger if exists access_sale_ov on public.access_overrides;
create trigger access_sale_ov after insert or update of state on public.access_overrides
  for each row execute function public.access_sale_ov();

create or replace function public.access_sale_ra() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; v numeric;
begin
  if new.state <> 'open' or (tg_op = 'UPDATE' and old.state = new.state) then return null; end if;
  select id, subject_id, title, price, discount_on, discount_price, free into r from public.reviews where id = new.review_id;
  if r.id is null or r.free then return null; end if;
  v := case when r.discount_on and r.discount_price is not null and r.discount_price < r.price then r.discount_price else r.price end;
  perform public.record_access_sale(new.student_id, r.subject_id, 'review', new.review_id, r.title, v);
  return null;
end $$;
drop trigger if exists access_sale_ra on public.review_access;
create trigger access_sale_ra after insert or update of state on public.review_access
  for each row execute function public.access_sale_ra();

-- the admin corrects an opening (another price, e.g. after a promo code, or 0 = no charge) or says who took the money
create or replace function public.edit_access_sale(p_id uuid, p_price numeric, p_collector text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_price is null or p_price < 0 or p_price > 1000000 then raise exception 'bad amount'; end if;
  if p_collector is not null and p_collector not in ('teacher','academy') then raise exception 'bad collector'; end if;
  update public.access_sales set price = round(p_price, 2), collector = coalesce(p_collector, collector),
    edited_by = auth.uid(), edited_at = now() where id = p_id;
  if not found then raise exception 'not found'; end if;
end $$;
revoke execute on function public.edit_access_sale(uuid, numeric, text) from public, anon;
grant execute on function public.edit_access_sale(uuid, numeric, text) to authenticated;

-- ============ 4) transfers between a teacher and the academy (recorded by the admin) ============
-- to_academy = the teacher sent the academy its share; to_teacher = the academy paid the teacher his share
create table if not exists public.teacher_settlements (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  direction text not null check (direction in ('to_academy','to_teacher')),
  amount numeric(10,2) not null check (amount > 0 and amount <= 1000000),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists teacher_settlements_teacher on public.teacher_settlements (teacher_id, created_at desc);
alter table public.teacher_settlements enable row level security;
drop policy if exists ts_read on public.teacher_settlements;
drop policy if exists ts_write on public.teacher_settlements;
create policy ts_read on public.teacher_settlements for select to authenticated using (public.is_admin() or teacher_id = auth.uid());
create policy ts_write on public.teacher_settlements for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.teacher_settlements from anon;
grant select, insert, delete on public.teacher_settlements to authenticated;
grant all on public.teacher_settlements to service_role;

-- a teacher's account with the academy. balance > 0: the academy owes the teacher; < 0: the teacher owes the academy.
create or replace function public.teacher_account(p_teacher uuid)
returns table (sales bigint, sales_total numeric, teacher_earned numeric, teacher_collected numeric, academy_collected numeric,
               owes_academy numeric, owed_by_academy numeric, paid_to_academy numeric, paid_to_teacher numeric, balance numeric)
language sql stable security definer set search_path = public as $$
  with ok as (select public.is_admin() or p_teacher = auth.uid() as yes),
  s as (select * from public.access_sales where teacher_id = p_teacher and (select yes from ok)),
  m as (select * from public.teacher_settlements where teacher_id = p_teacher and (select yes from ok)),
  a as (select
      count(*) as n,
      coalesce(sum(price), 0) as total,
      coalesce(sum(round(price * teacher_percent / 100, 2)), 0) as earned,
      coalesce(sum(price) filter (where collector = 'teacher'), 0) as t_coll,
      coalesce(sum(price) filter (where collector = 'academy'), 0) as a_coll,
      coalesce(sum(price - round(price * teacher_percent / 100, 2)) filter (where collector = 'teacher'), 0) as owes,
      coalesce(sum(round(price * teacher_percent / 100, 2)) filter (where collector = 'academy'), 0) as owed
    from s),
  b as (select
      coalesce(sum(amount) filter (where direction = 'to_academy'), 0) as to_a,
      coalesce(sum(amount) filter (where direction = 'to_teacher'), 0) as to_t
    from m)
  select a.n, a.total, a.earned, a.t_coll, a.a_coll, a.owes, a.owed, b.to_a, b.to_t,
         (a.owed - b.to_t) - (a.owes - b.to_a)
  from a, b
$$;
revoke execute on function public.teacher_account(uuid) from public, anon;
grant execute on function public.teacher_account(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
