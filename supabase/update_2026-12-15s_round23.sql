-- Round 23 (Dec 15): promo codes
-- * The student's promo card shows the course price before and after the code (the code works on the price
--   after any discount already set on the course). my_promos() now also returns the course price fields.
-- * New kind of code: "first N new students". Each new sign-up, in sign-up order, gets it until the number the
--   admin set is used up; then it stops by itself. The count goes down inside the database, row-locked, so two
--   students signing up at the same moment can never both take the last one. Test accounts don't use up a place.
-- * New kind of code: "random draw". The admin picks how many registered students win (and, if he likes, one track);
--   the database draws them at random, fairly and with no repeats. Test, blocked, removed and not-yet-approved
--   accounts are never drawn, nor students who already have the course open.
-- * Each code says where the student sends the screenshot: the academy's WhatsApp (or Messages), a group link,
--   a post on their own page that mentions the academy's page, or a comment on one post. Links must start with https://
-- Run after round 22b. Safe to run twice.

alter table public.promo_codes drop constraint if exists promo_codes_target_check;
alter table public.promo_codes add constraint promo_codes_target_check check (target in ('people','random','first','draw'));

alter table public.promo_codes add column if not exists share_kind text not null default 'whatsapp';
alter table public.promo_codes drop constraint if exists promo_codes_share_kind_check;
alter table public.promo_codes add constraint promo_codes_share_kind_check check (share_kind in ('whatsapp','group','post','comment'));
alter table public.promo_codes add column if not exists share_link text;
alter table public.promo_codes drop constraint if exists promo_codes_share_link_check;
alter table public.promo_codes add constraint promo_codes_share_link_check
  check (share_link is null or (char_length(share_link) <= 500 and share_link ~ '^https://[^[:space:]<>"]+$'));
alter table public.promo_codes drop constraint if exists promo_codes_share_need_link;
alter table public.promo_codes add constraint promo_codes_share_need_link check (share_kind = 'whatsapp' or share_link is not null);
-- the track a draw was limited to (empty = every track)
alter table public.promo_codes add column if not exists draw_track uuid references public.universities(id) on delete set null;

-- random draw: give a "draw" code to p_count registered students picked at random (admin only).
-- Can be run again on the same code to draw more; a student never wins the same code twice.
create or replace function public.promo_draw(p_promo uuid, p_count int) returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int; v_uni uuid; v_fac text; v_lvl text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into c from public.promo_codes where id = p_promo for update;
  if not found or c.target <> 'draw' or not c.active or (c.expires_at is not null and c.expires_at <= now()) then return 0; end if;
  if c.subject_id is not null then
    select university_id, faculty, level into v_uni, v_fac, v_lvl from public.subjects where id = c.subject_id;
  end if;
  insert into public.promo_offers (promo_id, student_id)
    select c.id, p.id from public.profiles p
    where p.role = 'student' and p.removed_at is null and not p.blocked and not p.is_test and p.approval = 'approved'
      and (c.draw_track is null or p.university_id = c.draw_track)
      and (c.subject_id is null or (
            p.university_id = v_uni
            and (v_fac is null or p.faculty is null or p.faculty = v_fac)
            and (v_lvl is null or p.study_year is null or p.study_year = v_lvl)
            and not public.has_subject_access(p.id, c.subject_id)))
      and not exists (select 1 from public.promo_offers o where o.promo_id = c.id and o.student_id = p.id)
    order by random()
    limit greatest(1, least(coalesce(p_count, 0), 1000))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.promo_draw(uuid, int) from public, anon;
grant execute on function public.promo_draw(uuid, int) to authenticated, service_role;

-- called by the server right after a sign-up: a promo for this new student
-- (1) a code made for their email / number, (2) a "first N new students" code with places left (oldest code first),
-- (3) a random code with places left, by its chance
create or replace function public.offer_promo(p_student uuid) returns text
language plpgsql security definer set search_path = public as $$
declare st record; pr record;
begin
  select id, email, phone, role, is_test into st from public.profiles where id = p_student;
  if not found or st.role <> 'student' then return null; end if;
  select * into pr from public.promo_codes c
    where c.active and (c.expires_at is null or c.expires_at > now()) and c.target = 'people'
      and public.promo_matches(c.people, st.email, st.phone)
      and not exists (select 1 from public.promo_offers o where o.promo_id = c.id and o.student_id = p_student)
    order by c.created_at desc limit 1;
  if found then
    insert into public.promo_offers (promo_id, student_id) values (pr.id, p_student) on conflict do nothing;
    return pr.code;
  end if;
  -- first come, first served: the row lock makes sign-ups at the same moment wait their turn
  for pr in
    select * from public.promo_codes c
      where c.active and (c.expires_at is null or c.expires_at > now()) and c.target = 'first' and c.random_left > 0
        and not exists (select 1 from public.promo_offers o where o.promo_id = c.id and o.student_id = p_student)
      order by c.created_at, c.id for update
  loop
    if not coalesce(st.is_test, false) then
      update public.promo_codes set random_left = random_left - 1 where id = pr.id and random_left > 0;
      if not found then continue; end if;
    end if;
    insert into public.promo_offers (promo_id, student_id) values (pr.id, p_student) on conflict do nothing;
    return pr.code;
  end loop;
  select * into pr from public.promo_codes c
    where c.active and (c.expires_at is null or c.expires_at > now()) and c.target = 'random' and c.random_left > 0
    order by random() limit 1 for update;
  if not found or random() * 100 >= pr.chance then return null; end if;
  if not coalesce(st.is_test, false) then
    update public.promo_codes set random_left = random_left - 1 where id = pr.id and random_left > 0;
    if not found then return null; end if;
  end if;
  insert into public.promo_offers (promo_id, student_id) values (pr.id, p_student) on conflict do nothing;
  return pr.code;
end $$;
revoke all on function public.offer_promo(uuid) from public, anon, authenticated;
grant execute on function public.offer_promo(uuid) to service_role;

-- the student's own promos, with the course price (before the code) for the card
drop function if exists public.my_promos();
create function public.my_promos()
returns table (promo_id uuid, code text, subject_id uuid, subject_name text, discount_kind text, discount numeric,
  redeemed_at timestamptz, expires_at timestamptz, usable boolean,
  month_price numeric, discount_on boolean, discount_price numeric, share_kind text, share_link text)
language sql stable security definer set search_path = public as $$
  select c.id, c.code, c.subject_id, s.name, c.discount_kind, c.discount, o.redeemed_at, c.expires_at,
    c.active and (c.expires_at is null or c.expires_at > now()),
    s.month_price, s.discount_on, s.discount_price, c.share_kind, c.share_link
  from public.promo_offers o join public.promo_codes c on c.id = o.promo_id
  left join public.subjects s on s.id = c.subject_id
  where o.student_id = auth.uid()
  order by o.offered_at desc
$$;
revoke all on function public.my_promos() from public, anon;
grant execute on function public.my_promos() to authenticated, service_role;

notify pgrst, 'reload schema';
