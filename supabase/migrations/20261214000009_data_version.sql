-- Phase 11 – cheap "version" of every table the engine reads. The app keeps the last engine
-- result in memory and only reloads the data when this value changes (one round trip instead of
-- ~10 paginated reads). Purchases and sales: row count + latest `updated_at` (a delete changes
-- the count, an insert or update changes the timestamp). Small tables: hash of their content.
-- Security invoker: it sees exactly what the caller's RLS lets them read.
create or replace function public.data_version()
returns text
language sql
stable
set search_path = public
as $$
  select md5(concat_ws('|',
    (select count(*)::text || ':' || coalesce(max(updated_at)::text, '') from purchases),
    (select count(*)::text || ':' || coalesce(max(updated_at)::text, '') from sales),
    (select coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from products t),
    (select coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from recipe_components t),
    (select coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from companies t),
    (select coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from statuses t),
    (select coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from markets t),
    (select coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from reps t),
    (select coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from quotas t),
    (select coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from settings t)
  ));
$$;

revoke all on function public.data_version() from public, anon;
grant execute on function public.data_version() to authenticated;
