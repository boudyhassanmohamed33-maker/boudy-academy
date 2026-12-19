-- Speed fix (Dec 19): index every unindexed foreign key, and wrap auth.uid()/jwt()/role()
-- in (select ...) inside RLS policies so Postgres evaluates them once per query, not per row.
-- No data changes; policy logic is identical.
do $$
declare r record; cols text; q text; w text;
begin
  for r in
    select c.conrelid, c.conname, c.conkey, n.nspname, cl.relname
    from pg_constraint c join pg_class cl on cl.oid=c.conrelid join pg_namespace n on n.oid=cl.relnamespace
    where c.contype='f' and n.nspname='public'
      and not exists (select 1 from pg_index i where i.indrelid=c.conrelid
        and (i.indkey::int2[])[0:array_length(c.conkey,1)-1] @> c.conkey
        and c.conkey @> (i.indkey::int2[])[0:array_length(c.conkey,1)-1])
  loop
    select string_agg(quote_ident(a.attname), ', ' order by k.ord) into cols
    from unnest(r.conkey) with ordinality k(attnum,ord)
    join pg_attribute a on a.attrelid=r.conrelid and a.attnum=k.attnum;
    execute format('create index if not exists %I on %I.%I (%s)',
      left('ix_fk_'||r.relname||'_'||r.conname,63), r.nspname, r.relname, cols);
  end loop;

  for r in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname='public'
      and (coalesce(qual,'')||coalesce(with_check,'')) ~ '(?<!SELECT )auth\.(uid|jwt|role)\(\)'
  loop
    q := case when r.qual is not null then ' using ('||regexp_replace(r.qual,'(?<!SELECT )auth\.(uid|jwt|role)\(\)','(select auth.\1())','g')||')' else '' end;
    w := case when r.with_check is not null then ' with check ('||regexp_replace(r.with_check,'(?<!SELECT )auth\.(uid|jwt|role)\(\)','(select auth.\1())','g')||')' else '' end;
    execute format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename) || q || w;
  end loop;
end $$;
