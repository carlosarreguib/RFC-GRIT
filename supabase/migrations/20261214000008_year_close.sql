-- Phase 10 – guided year close. Both functions run with the caller's rights (security invoker):
-- RLS keeps them admin-only (purchases of type Opening, settings, quotas and year_closes are
-- admin-writable) and everything happens in one transaction.
--
-- close_year: creates the Opening lines of the new RFC year, moves settings.opening_date one year
-- forward, optionally sets the new year's F-Gas quota and stores a snapshot in year_closes.
--   p_lines    [{product_id, origin, qty, price}] – one Opening line per stock position
--   p_quota    quota (tCO2eq) of the new year, null = leave as is
--   p_snapshot proposal + final values, kept for the audit trail
create or replace function public.close_year(p_lines jsonb, p_quota numeric, p_snapshot jsonb)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_old       date;
  v_new       date;
  v_ids       uuid[];
  v_had_quota boolean := false;
  v_prev      numeric;
  v_id        uuid;
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Only an admin can close the year' using errcode = '42501';
  end if;

  select opening_date into v_old from settings where id = 1 for update;
  if v_old is null then
    raise exception 'Settings are missing' using errcode = 'P0002';
  end if;
  v_new := (v_old + interval '1 year')::date;

  if exists (select 1 from purchases where type = 'Opening' and delivery_date = v_new) then
    raise exception 'year_close: openings already exist' using errcode = '23505';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'year_close: no lines' using errcode = '23514';
  end if;

  with ins as (
    insert into purchases (type, product_id, origin, qty, price, order_date, delivery_date,
                           source, created_by, updated_by)
    select 'Opening', x.product_id, x.origin, x.qty, x.price, null, v_new,
           'Year close', auth.uid(), auth.uid()
    from jsonb_to_recordset(p_lines) as x(product_id uuid, origin public.origin_kind,
                                          qty numeric, price numeric)
    returning id
  )
  select array_agg(id) into v_ids from ins;

  if p_quota is not null then
    select true, quota_tco2eq into v_had_quota, v_prev
    from quotas where year = extract(year from v_new)::int;
    v_had_quota := coalesce(v_had_quota, false);
    insert into quotas (year, quota_tco2eq) values (extract(year from v_new)::int, p_quota)
    on conflict (year) do update set quota_tco2eq = excluded.quota_tco2eq;
  end if;

  update settings set opening_date = v_new where id = 1;

  insert into year_closes (year, opening_date_before, opening_date_after, snapshot, created_by)
  values (
    extract(year from v_old)::int, v_old, v_new,
    coalesce(p_snapshot, '{}'::jsonb) || jsonb_build_object(
      'opening_line_ids', to_jsonb(v_ids),
      'new_quota', p_quota,
      'had_quota_row', v_had_quota,
      'previous_quota', v_prev
    ),
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- undo_year_close: only the latest close, and only while nothing has been entered in the new
-- year since (no purchase or sale dated in the new year was created after the close). Deletes
-- the Opening lines created by the close and restores the opening date and the quota.
create or replace function public.undo_year_close(p_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  c year_closes%rowtype;
  v_ids uuid[];
begin
  if public.current_app_role() is distinct from 'admin' then
    raise exception 'Only an admin can undo a year close' using errcode = '42501';
  end if;

  select * into c from year_closes where id = p_id for update;
  if not found or c.undone_at is not null then
    raise exception 'year_close: not undoable' using errcode = '23514';
  end if;
  if exists (select 1 from year_closes where undone_at is null and created_at > c.created_at) then
    raise exception 'year_close: not the latest' using errcode = '23514';
  end if;
  if (select opening_date from settings where id = 1) is distinct from c.opening_date_after then
    raise exception 'year_close: opening date changed' using errcode = '23514';
  end if;

  select coalesce(array_agg(x::uuid), '{}') into v_ids
  from jsonb_array_elements_text(c.snapshot -> 'opening_line_ids') as x;

  if exists (
       select 1 from purchases
       where delivery_date >= c.opening_date_after and created_at > c.created_at
         and not (id = any (v_ids))
     )
     or exists (
       select 1 from sales where date >= c.opening_date_after and created_at > c.created_at
     ) then
    raise exception 'year_close: movements exist' using errcode = '23514';
  end if;

  delete from purchases where id = any (v_ids);
  update settings set opening_date = c.opening_date_before where id = 1;

  if (c.snapshot ->> 'new_quota') is not null then
    if (c.snapshot ->> 'had_quota_row')::boolean then
      update quotas set quota_tco2eq = (c.snapshot ->> 'previous_quota')::numeric
      where year = extract(year from c.opening_date_after)::int;
    else
      delete from quotas where year = extract(year from c.opening_date_after)::int;
    end if;
  end if;

  update year_closes set undone_at = now() where id = p_id;
end;
$$;

revoke all on function public.close_year(jsonb, numeric, jsonb) from public, anon;
revoke all on function public.undo_year_close(uuid) from public, anon;
grant execute on function public.close_year(jsonb, numeric, jsonb) to authenticated;
grant execute on function public.undo_year_close(uuid) to authenticated;
