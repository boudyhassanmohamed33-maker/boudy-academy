-- Round 24 (Dec 15): the promo card stays for the code's whole period, then goes away by itself
-- * A code for one course stops showing once that course is opened for the student.
-- * A code for "any course" stops showing once a new course is opened for the student after they activated it.
-- * Every code stops showing when its end date passes (as before).
-- my_promos() now also returns "done" = the student already got the course, so the card is hidden.
-- Run after round 23. Safe to run twice.

alter table public.promo_offers add column if not exists open_before uuid[];

-- the courses a student can enter right now (opened by the academy, or with a running subscription), minus locked ones
create or replace function public.promo_open_subjects(p_student uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x.sid), '{}') from (
    select subject_id sid from public.access_overrides
      where student_id = p_student and lesson_id is null and state in ('open','all')
    union
    select subject_id from public.subscriptions
      where student_id = p_student and now() between starts_at and ends_at
  ) x
  where not exists (select 1 from public.access_overrides l
    where l.student_id = p_student and l.subject_id = x.sid and l.lesson_id is null and l.state = 'locked')
$$;
revoke all on function public.promo_open_subjects(uuid) from public, anon, authenticated;
grant execute on function public.promo_open_subjects(uuid) to service_role;

-- the student types the code they were shown (now also remembers which courses were already open)
create or replace function public.redeem_promo(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; o record; k text := upper(btrim(coalesce(p_code, '')));
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and role = 'student' and not blocked) then
    raise exception 'not allowed';
  end if;
  select * into c from public.promo_codes where code = k;
  if not found then return jsonb_build_object('ok', false, 'why', 'wrong'); end if;
  select * into o from public.promo_offers where promo_id = c.id and student_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'wrong'); end if;
  if not c.active or (c.expires_at is not null and c.expires_at <= now()) then return jsonb_build_object('ok', false, 'why', 'ended'); end if;
  if o.redeemed_at is null then
    update public.promo_offers set redeemed_at = now(), open_before = public.promo_open_subjects(auth.uid())
      where promo_id = c.id and student_id = auth.uid();
  end if;
  return jsonb_build_object('ok', true, 'code', c.code, 'kind', c.discount_kind, 'discount', c.discount,
    'subject', (select name from public.subjects where id = c.subject_id));
end $$;
revoke all on function public.redeem_promo(text) from public, anon;
grant execute on function public.redeem_promo(text) to authenticated, service_role;

-- the student's own promos, with the course price, where to send the screenshot, and whether they already got the course
drop function if exists public.my_promos();
create function public.my_promos()
returns table (promo_id uuid, code text, subject_id uuid, subject_name text, discount_kind text, discount numeric,
  redeemed_at timestamptz, expires_at timestamptz, usable boolean,
  month_price numeric, discount_on boolean, discount_price numeric, share_kind text, share_link text, done boolean)
language sql stable security definer set search_path = public as $$
  with mine as (select public.promo_open_subjects(auth.uid()) a)
  select c.id, c.code, c.subject_id, s.name, c.discount_kind, c.discount, o.redeemed_at, c.expires_at,
    c.active and (c.expires_at is null or c.expires_at > now()),
    s.month_price, s.discount_on, s.discount_price, c.share_kind, c.share_link,
    case
      when c.subject_id is not null then c.subject_id = any (mine.a)
      when o.redeemed_at is null then false
      when o.open_before is not null then exists (select 1 from unnest(mine.a) x where not (x = any (o.open_before)))
      -- activated before round 24: a course opened after the code was activated
      else exists (select 1 from public.access_overrides v where v.student_id = o.student_id and v.lesson_id is null
                     and v.state in ('open','all') and v.created_at >= o.redeemed_at and v.subject_id = any (mine.a))
        or exists (select 1 from public.subscriptions b where b.student_id = o.student_id and b.created_at >= o.redeemed_at
                     and b.subject_id = any (mine.a))
    end
  from public.promo_offers o join public.promo_codes c on c.id = o.promo_id
  left join public.subjects s on s.id = c.subject_id
  cross join mine
  where o.student_id = auth.uid()
  order by o.offered_at desc
$$;
revoke all on function public.my_promos() from public, anon;
grant execute on function public.my_promos() to authenticated, service_role;

notify pgrst, 'reload schema';
