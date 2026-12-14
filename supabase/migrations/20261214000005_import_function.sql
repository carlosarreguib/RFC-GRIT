-- Phase 5 – one-off Excel import. A single function = a single transaction: either everything is
-- imported or nothing is. Only the secret key (service_role) can run it. It is dropped again in
-- the next migration once the import has been done.

create or replace function public.import_excel_data(payload jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  reset boolean := coalesce((payload ->> 'reset')::boolean, false);
  n jsonb := '{}'::jsonb;
  expected int;
  inserted int;
begin
  if not reset and (
       exists (select 1 from purchases) or exists (select 1 from sales)
    or exists (select 1 from products)  or exists (select 1 from companies)
  ) then
    raise exception 'The tables already contain data. Run with reset to replace it.'
      using errcode = 'check_violation';
  end if;

  if reset then
    delete from sales;
    delete from purchases;
    delete from recipe_components;
    delete from products;
    delete from companies;
  end if;

  -- ---- lists (upsert: the seed migration already loaded the defaults)
  insert into statuses (name, basis, probability)
  select x.name, x.basis::status_basis, x.probability
  from jsonb_to_recordset(payload -> 'statuses') as x(name text, basis text, probability numeric)
  on conflict (name) do update set basis = excluded.basis, probability = excluded.probability;

  insert into markets (name, channel)
  select x.name, x.channel::channel_kind
  from jsonb_to_recordset(payload -> 'markets') as x(name text, channel text)
  on conflict (name) do update set channel = excluded.channel;

  insert into incoterms (code)
  select jsonb_array_elements_text(payload -> 'incoterms')
  on conflict (code) do nothing;

  insert into reps (code)
  select jsonb_array_elements_text(payload -> 'reps')
  on conflict (code) do nothing;

  -- ---- settings and quotas
  update settings set
    opening_date = (payload -> 'settings' ->> 'opening_date')::date,
    current_month_override = (payload -> 'settings' ->> 'current_month_override')::date,
    pipeline_threshold = (payload -> 'settings' ->> 'pipeline_threshold')::numeric
  where id = 1;

  insert into quotas (year, quota_tco2eq)
  select x.year, x.quota_tco2eq
  from jsonb_to_recordset(payload -> 'quotas') as x(year int, quota_tco2eq numeric)
  on conflict (year) do update set quota_tco2eq = excluded.quota_tco2eq;

  -- ---- companies
  insert into companies (name, role, market)
  select x.name, x.role::company_role, x.market
  from jsonb_to_recordset(payload -> 'companies') as x(name text, role text, market text);
  get diagnostics inserted = row_count;
  n := n || jsonb_build_object('companies', inserted);

  -- ---- products and recipes
  insert into products (name, trade_name, category, is_stock, stock_order, split_eu_cn, default_eu_pct, gwp_ar4, std_cost_eur_kg)
  select x.name, x.trade_name, x.category::product_category, x.is_stock, x.stock_order, x.split_eu_cn,
         x.default_eu_pct, x.gwp_ar4, x.std_cost_eur_kg
  from jsonb_to_recordset(payload -> 'products') as x(
    name text, trade_name text, category text, is_stock boolean, stock_order int, split_eu_cn boolean,
    default_eu_pct numeric, gwp_ar4 numeric, std_cost_eur_kg numeric)
  ;
  get diagnostics inserted = row_count;
  n := n || jsonb_build_object('products', inserted);

  update products p set aerosol_grade_product_id = a.id
  from jsonb_to_recordset(payload -> 'products') as x(name text, aerosol_grade text)
  join products a on a.name = x.aerosol_grade
  where p.name = x.name and x.aerosol_grade is not null;

  insert into recipe_components (product_id, component_product_id, share)
  select p.id, c.id, x.share
  from jsonb_to_recordset(payload -> 'recipes') as x(product text, component text, share numeric)
  join products p on p.name = x.product
  join products c on c.name = x.component;
  get diagnostics inserted = row_count;
  expected := jsonb_array_length(payload -> 'recipes');
  if inserted <> expected then
    raise exception 'Recipes: % of % rows resolved', inserted, expected;
  end if;
  n := n || jsonb_build_object('recipe_components', inserted);

  -- ---- purchases (created_at keeps the Excel row order: the engine relies on it for ties)
  insert into purchases (type, rep_id, order_date, delivery_date, product_id, reclaimed, qty, origin,
                         supplier_id, price, incoterm, status, prob, notes, source, created_at)
  select x.type::purchase_type, r.id, x.order_date, x.delivery_date, p.id, x.reclaimed, x.qty,
         x.origin::origin_kind, c.id, x.price, x.incoterm, x.status, x.prob, x.notes, x.source,
         now() + e.ord * interval '1 millisecond'
  from jsonb_array_elements(payload -> 'purchases') with ordinality as e(obj, ord)
  cross join lateral jsonb_to_record(e.obj) as x(
    type text, rep text, order_date date, delivery_date date, product text, reclaimed boolean, qty numeric,
    origin text, supplier text, price numeric, incoterm text, status text, prob numeric, notes text,
    source text)
  left join reps r on r.code = x.rep
  join products p on p.name = x.product
  left join companies c on c.name = x.supplier;
  get diagnostics inserted = row_count;
  expected := jsonb_array_length(payload -> 'purchases');
  if inserted <> expected then
    raise exception 'Purchases: % of % rows resolved (unknown product?)', inserted, expected;
  end if;
  n := n || jsonb_build_object('purchases', inserted);

  -- ---- sales
  insert into sales (type, rep_id, date, product_id, reclaimed, qty, market, customer_id, price,
                     incoterm, status, prob, eu_pct_by_component, aerosol_pct, notes, created_at)
  select x.type::sale_type, r.id, x.date, p.id, x.reclaimed, x.qty, x.market, c.id, x.price,
         x.incoterm, x.status, x.prob, coalesce(x.eu_pct_by_component, '{}'::jsonb), x.aerosol_pct, x.notes,
         now() + e.ord * interval '1 millisecond'
  from jsonb_array_elements(payload -> 'sales') with ordinality as e(obj, ord)
  cross join lateral jsonb_to_record(e.obj) as x(
    type text, rep text, date date, product text, reclaimed boolean, qty numeric, market text,
    customer text, price numeric, incoterm text, status text, prob numeric,
    eu_pct_by_component jsonb, aerosol_pct numeric, notes text)
  left join reps r on r.code = x.rep
  join products p on p.name = x.product
  left join companies c on c.name = x.customer;
  get diagnostics inserted = row_count;
  expected := jsonb_array_length(payload -> 'sales');
  if inserted <> expected then
    raise exception 'Sales: % of % rows resolved (unknown product?)', inserted, expected;
  end if;
  n := n || jsonb_build_object('sales', inserted);

  return n;
end;
$$;

revoke all on function public.import_excel_data(jsonb) from public, anon, authenticated;
grant execute on function public.import_excel_data(jsonb) to service_role;
