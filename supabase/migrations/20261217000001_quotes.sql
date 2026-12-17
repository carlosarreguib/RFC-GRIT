-- Phase 12 – quotation tool (replaces "Quotation Tool – Refrigerants.xlsx", DOMAIN_RULES §12).
-- Nothing is stored while a quote is being calculated: only a confirmed offer is written, as one
-- `quotes` row + one `quote_lines` row and one `sales` row (status Quotation) per product.

-- EU quota fee: € per tCO2eq (fee €/kg = GWP × value / 1000). The Excel used 0.003 €/kg per GWP = 3.
alter table public.settings
  add column if not exists quota_fee_eur_per_t numeric not null default 3
    check (quota_fee_eur_per_t >= 0);

-- Component costs used to quote (the Excel "Costs" sheet), per product and origin. Values are
-- entered by an admin (they are business data: not seeded here).
create table public.quote_costs (
  product_id     uuid primary key references public.products (id) on delete cascade,
  cost_eu        numeric check (cost_eu >= 0),
  cost_cn        numeric check (cost_cn >= 0),
  -- share produced in China proposed for this component (0–1); ignored when cost_cn is null
  default_cn_pct numeric not null default 0 check (default_cn_pct between 0 and 1),
  updated_by     uuid references auth.users (id) on delete set null,
  updated_at     timestamptz not null default now()
);
create trigger quote_costs_updated_at before update on public.quote_costs
  for each row execute function public.set_updated_at();

-- Packaging shown on the customer offer
create table public.packaging_formats (
  code     text primary key,
  label_es text not null,
  label_en text not null,
  active   boolean not null default true,
  sort     integer not null default 0
);
insert into public.packaging_formats (code, label_es, label_en, sort) values
  ('DRUM', 'Bidón', 'Roll drum', 1),
  ('CYL12', 'Cilindro 12 L recargable', '12L refillable cylinder', 2),
  ('BOTTLE', 'Botellón', 'Bottle', 3),
  ('ISO', 'Cisterna', 'ISO tank', 4)
on conflict (code) do nothing;

create table public.quotes (
  id            uuid primary key default gen_random_uuid(),
  number        text not null unique,
  company_id    uuid not null references public.companies (id) on delete restrict,
  language      text not null default 'es' check (language in ('es', 'en')),
  incoterm      text references public.incoterms (code) on update cascade on delete set null,
  place         text,
  expected_date date not null check (expected_date between date '2020-01-01' and date '2040-12-31'),
  notes         text,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index quotes_company_idx on public.quotes (company_id);

create table public.quote_lines (
  id                 uuid primary key default gen_random_uuid(),
  quote_id           uuid not null references public.quotes (id) on delete cascade,
  position           integer not null default 0,
  sale_id            uuid references public.sales (id) on delete set null,
  product_id         uuid not null references public.products (id) on delete restrict,
  format_code        text references public.packaging_formats (code) on update cascade on delete set null,
  qty                numeric not null check (qty > 0),
  base_price         numeric not null check (base_price >= 0),
  pass_fee           boolean not null default false,
  fee_kg             numeric not null default 0 check (fee_kg >= 0),
  -- snapshot of the calculation when the offer was confirmed (not read by the engine)
  cost_kg            numeric,
  royalty            numeric not null default 0 check (royalty >= 0),
  containers         numeric not null default 0 check (containers >= 0),
  cost_per_container numeric not null default 0 check (cost_per_container >= 0),
  cn_split           jsonb not null default '{}'::jsonb check (public.jsonb_all_fractions(cn_split)),
  aerosol_pct        numeric check (aerosol_pct between 0 and 1),
  profit_kg          numeric,
  tco2eq             numeric,
  profit_cn          numeric
);
create index quote_lines_quote_idx on public.quote_lines (quote_id);
create index quote_lines_sale_idx on public.quote_lines (sale_id);

-- ---------------------------------------------------------------------------
-- RLS: everybody active reads; admin + comercial write offers; admin writes costs and formats
-- ---------------------------------------------------------------------------
alter table public.quote_costs       enable row level security;
alter table public.packaging_formats enable row level security;
alter table public.quotes            enable row level security;
alter table public.quote_lines       enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['quote_costs', 'packaging_formats', 'quotes', 'quote_lines'] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select public.is_active_user()))',
      t || '_select', t);
  end loop;
  foreach t in array array['quote_costs', 'packaging_formats'] loop
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select public.current_app_role()) = ''admin'')',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select public.current_app_role()) = ''admin'') with check ((select public.current_app_role()) = ''admin'')',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select public.current_app_role()) = ''admin'')',
      t || '_delete', t);
  end loop;
  -- offers: admin and comercial create them; only admin corrects or deletes them
  foreach t in array array['quotes', 'quote_lines'] loop
    execute format(
      'create policy %I on public.%I for insert to authenticated with check ((select public.current_app_role()) in (''admin'', ''comercial''))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using ((select public.current_app_role()) = ''admin'') with check ((select public.current_app_role()) = ''admin'')',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using ((select public.current_app_role()) = ''admin'')',
      t || '_delete', t);
  end loop;
end $$;

create or replace function public.stamp_updated_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;
create trigger quote_costs_audit before insert or update on public.quote_costs
  for each row execute function public.stamp_updated_by();

-- ---------------------------------------------------------------------------
-- confirm_quote: one transaction, caller's rights (RLS: admin / comercial).
--   p_header {company_id, language, incoterm, place, expected_date, notes}
--   p_lines  [{product_id, format_code, qty, base_price, pass_fee, fee_kg, price, cost_kg,
--              royalty, containers, cost_per_container, cn_split, eu_pct, aerosol_pct,
--              profit_kg, tco2eq, profit_cn}]
-- Creates the quote (number Q-YYYY-NNNN), one Sale per line (status Quotation, market of the
-- customer, rep of the user, price = price per kg charged to the customer) and its quote line.
-- Returns {id, number}.
-- ---------------------------------------------------------------------------
create or replace function public.confirm_quote(p_header jsonb, p_lines jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_role    public.user_role := public.current_app_role();
  v_company companies%rowtype;
  v_date    date := (p_header ->> 'expected_date')::date;
  v_year    text := to_char(coalesce((p_header ->> 'expected_date')::date, current_date), 'YYYY');
  v_number  text;
  v_quote   uuid;
  v_rep     uuid;
  v_sale    uuid;
  v_note    text;
  l         jsonb;
  i         integer := 0;
begin
  if v_role is null or v_role not in ('admin', 'comercial') then
    raise exception 'Only admin or comercial can confirm a quote' using errcode = '42501';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'quote: no lines' using errcode = '23514';
  end if;
  select * into v_company from companies where id = (p_header ->> 'company_id')::uuid;
  if not found then
    raise exception 'quote: unknown customer' using errcode = '23503';
  end if;
  if v_company.market is null then
    raise exception 'quote: customer without market' using errcode = '23514';
  end if;

  -- correlative number per year (the lock serialises concurrent confirmations)
  lock table quotes in share row exclusive mode;
  select 'Q-' || v_year || '-' || lpad((coalesce(max(substring(number from 8)::int), 0) + 1)::text, 4, '0')
    into v_number
  from quotes where number like 'Q-' || v_year || '-%';

  select rep_id into v_rep from profiles where id = auth.uid();

  insert into quotes (number, company_id, language, incoterm, place, expected_date, notes, created_by)
  values (
    v_number, v_company.id, coalesce(p_header ->> 'language', 'es'),
    nullif(p_header ->> 'incoterm', ''), nullif(p_header ->> 'place', ''), v_date,
    nullif(p_header ->> 'notes', ''), auth.uid()
  )
  returning id into v_quote;

  v_note := 'Oferta ' || v_number;
  for l in select * from jsonb_array_elements(p_lines) loop
    i := i + 1;
    insert into sales (type, rep_id, date, product_id, qty, market, customer_id, price, incoterm,
                       status, eu_pct_by_component, aerosol_pct, notes)
    values (
      'Sale', v_rep, v_date, (l ->> 'product_id')::uuid, (l ->> 'qty')::numeric,
      v_company.market, v_company.id, (l ->> 'price')::numeric, nullif(p_header ->> 'incoterm', ''),
      'Quotation', coalesce(l -> 'eu_pct', '{}'::jsonb), (l ->> 'aerosol_pct')::numeric, v_note
    )
    returning id into v_sale;

    insert into quote_lines (quote_id, position, sale_id, product_id, format_code, qty, base_price,
                             pass_fee, fee_kg, cost_kg, royalty, containers, cost_per_container,
                             cn_split, aerosol_pct, profit_kg, tco2eq, profit_cn)
    values (
      v_quote, i, v_sale, (l ->> 'product_id')::uuid, nullif(l ->> 'format_code', ''),
      (l ->> 'qty')::numeric, (l ->> 'base_price')::numeric, coalesce((l ->> 'pass_fee')::boolean, false),
      coalesce((l ->> 'fee_kg')::numeric, 0), (l ->> 'cost_kg')::numeric,
      coalesce((l ->> 'royalty')::numeric, 0), coalesce((l ->> 'containers')::numeric, 0),
      coalesce((l ->> 'cost_per_container')::numeric, 0), coalesce(l -> 'cn_split', '{}'::jsonb),
      (l ->> 'aerosol_pct')::numeric, (l ->> 'profit_kg')::numeric, (l ->> 'tco2eq')::numeric,
      (l ->> 'profit_cn')::numeric
    );
  end loop;

  return jsonb_build_object('id', v_quote, 'number', v_number);
end;
$$;

revoke all on function public.confirm_quote(jsonb, jsonb) from public, anon;
grant execute on function public.confirm_quote(jsonb, jsonb) to authenticated;
