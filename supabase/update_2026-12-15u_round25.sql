-- round 25: the admin sets a task's amount after the task is done, not when giving it.
-- Run after update_2026-12-15t_round24.sql. Safe to run twice.

-- amount_pending = the admin still has to set the amount; nothing is added to the person's dues until then
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'staff_tasks' and column_name = 'amount_pending') then
    alter table public.staff_tasks add column amount_pending boolean not null default false;
    -- running tasks that were given no amount now wait for one after they are done
    update public.staff_tasks set amount_pending = true
      where status in ('open','returned') and amount = 0 and ledger_id is null;
  end if;
end $$;

-- the amount of a finished task can't change, except once through task_set_amount
create or replace function public.staff_tasks_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.status in ('done','approved')
     and (new.amount is distinct from old.amount or new.amount_pending is distinct from old.amount_pending)
     and coalesce(current_setting('app.task_amount', true), '') <> '1' then
    raise exception 'finished task';
  end if;
  if tg_op = 'UPDATE' and old.status in ('done','approved') and new.status = old.status
     and (new.assignee is distinct from old.assignee or new.proof is distinct from old.proof) then
    raise exception 'finished task';
  end if;
  if tg_op = 'INSERT' and not exists (select 1 from public.profiles p where p.id = new.assignee
       and p.role in ('teacher','assistant','manager','admin') and not p.blocked and p.removed_at is null) then
    raise exception 'not a team member';
  end if;
  return new;
end $$;

-- the person's own tasks; the amount shows only once the task is done and its amount is set
create or replace function public.my_tasks()
returns table (id uuid, title text, details text, proof text, lesson_id uuid, lesson_field text, lesson_title text,
  subject_name text, grant_kind text, starts_at timestamptz, due_at timestamptz, amount numeric, status text,
  proof_url text, proof_name text, has_file boolean, done_at timestamptz, late boolean, review_note text,
  reviewed_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.title, t.details, t.proof, t.lesson_id, t.lesson_field, l.title, s.name, t.grant_kind, t.starts_at, t.due_at,
    case when t.status in ('done','approved') and not t.amount_pending then t.amount else null end, t.status,
    t.proof_url, t.proof_name, t.proof_path is not null, t.done_at, t.late, t.review_note, t.reviewed_at, t.created_at
  from public.staff_tasks t
  left join public.lessons l on l.id = t.lesson_id
  left join public.subjects s on s.id = l.subject_id
  where t.assignee = auth.uid()
  order by t.created_at desc
  limit 300
$$;

-- "Done": as before, but a task whose amount is still to be set adds nothing to the balance yet
create or replace function public.task_done(p_id uuid, p_url text, p_path text, p_name text) returns numeric
language plpgsql security definer set search_path = public as $$
declare r record; u text := nullif(btrim(coalesce(p_url, '')), ''); fp text := nullif(btrim(coalesce(p_path, '')), ''); lid uuid;
begin
  select * into r from public.staff_tasks where id = p_id for update;
  if not found or r.assignee is distinct from auth.uid() then raise exception 'not found'; end if;
  if coalesce((select blocked from public.profiles where id = auth.uid()), true) then raise exception 'not allowed'; end if;
  if r.status not in ('open','returned') then raise exception 'already done'; end if;
  if r.proof = 'link' then
    if u is null or u !~ '^https://[^[:space:]]+$' or char_length(u) > 500 then raise exception 'bad link'; end if;
  else
    u := null;
  end if;
  if r.proof = 'file' then
    if fp is null or fp not like (p_id::text || '/%') or fp like '%..%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'task-files' and o.name = fp) then
      raise exception 'no file';
    end if;
  else
    fp := null;
  end if;
  if r.lesson_id is not null and r.lesson_field is not null and u is not null then
    insert into public.lesson_videos (lesson_id) values (r.lesson_id) on conflict (lesson_id) do nothing;
    if r.lesson_field = 'pdf' then update public.lesson_videos set pdf_url = u where lesson_id = r.lesson_id;
    elsif r.lesson_field = 'video' then update public.lesson_videos set solution_url = u where lesson_id = r.lesson_id;
    else update public.lesson_videos set solution_pdf_url = u where lesson_id = r.lesson_id; end if;
  end if;
  if r.amount > 0 and not r.amount_pending then
    insert into public.pay_ledger (staff_id, kind, amount, note, task_id, created_by)
      values (r.assignee, 'bonus', r.amount, left('Task · ' || r.title, 300), r.id, null)
      returning id into lid;
  end if;
  update public.staff_tasks set status = 'done', proof_url = u, proof_path = fp,
    proof_name = nullif(left(btrim(coalesce(p_name, '')), 200), ''), done_at = now(),
    late = (r.due_at is not null and now() > r.due_at), ledger_id = lid
    where id = p_id;
  return case when r.amount_pending then 0 else r.amount end;
end $$;

-- the admin sets the amount of a finished task (0 allowed); only now is it added to the person's dues
create or replace function public.task_set_amount(p_id uuid, p_amount numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare r record; a numeric(10,2); lid uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  a := round(coalesce(p_amount, -1), 2);
  if a < 0 or a > 100000 then raise exception 'bad amount'; end if;
  select * into r from public.staff_tasks where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if r.status not in ('done','approved') then raise exception 'not done'; end if;
  if not r.amount_pending then raise exception 'already set'; end if;
  if a > 0 then
    insert into public.pay_ledger (staff_id, kind, amount, note, task_id, created_by)
      values (r.assignee, 'bonus', a, left('Task · ' || r.title, 300), r.id, auth.uid())
      returning id into lid;
  end if;
  perform set_config('app.task_amount', '1', true);
  update public.staff_tasks set amount = a, amount_pending = false, ledger_id = lid where id = p_id;
  perform set_config('app.task_amount', '', true);
  return a;
end $$;

-- the admin accepts a finished task (its amount must be set first), or sends it back
-- (an amount already added is taken back off the balance; the amount itself stays for the next "Done")
create or replace function public.task_review(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; paid boolean; n text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into r from public.staff_tasks where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if r.status not in ('done','approved') then raise exception 'not done'; end if;
  if p_ok then
    if r.amount_pending then raise exception 'amount first'; end if;
    update public.staff_tasks set status = 'approved', review_note = n, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
    return;
  end if;
  if r.ledger_id is not null then
    select exists (select 1 from public.pay_ledger x where x.staff_id = r.assignee and x.kind = 'payout'
      and x.created_at >= (select y.created_at from public.pay_ledger y where y.id = r.ledger_id)) into paid;
    if coalesce(paid, false) then
      insert into public.pay_ledger (staff_id, kind, amount, note, task_id)
        values (r.assignee, 'deduction', r.amount, left('Task sent back · ' || r.title, 300), r.id);
    else
      delete from public.pay_ledger where id = r.ledger_id;
    end if;
  end if;
  update public.staff_tasks set status = 'returned', ledger_id = null, done_at = null, late = null,
    review_note = n, reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
end $$;

revoke all on function public.task_set_amount(uuid, numeric) from public, anon;
grant execute on function public.task_set_amount(uuid, numeric) to authenticated, service_role;

-- "Pay out" part of the balance: any amount above 0 up to the balance (e.g. half now, half later). Admin only.
create or replace function public.pay_out_amount(p_staff uuid, p_amount numeric, p_note text default null) returns numeric
language plpgsql security definer set search_path = public as $$
declare bal numeric; a numeric(10,2);
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('payout:' || p_staff::text));
  bal := public.staff_balance(p_staff);
  if bal <= 0 then raise exception 'nothing to pay'; end if;
  a := round(coalesce(p_amount, bal), 2);
  if a <= 0 then raise exception 'bad amount'; end if;
  if a > bal then raise exception 'more than balance'; end if;
  insert into public.pay_ledger (staff_id, kind, amount, note) values (p_staff, 'payout', a, nullif(left(btrim(coalesce(p_note, '')), 300), ''));
  return a;
end $$;
revoke all on function public.pay_out_amount(uuid, numeric, text) from public, anon;
grant execute on function public.pay_out_amount(uuid, numeric, text) to authenticated, service_role;

notify pgrst, 'reload schema';
