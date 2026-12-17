-- Offer: gas price, EU quota fee and IGF per line, number of packages, deposit and freight.
--
-- * IGF (Spanish tax on fluorinated gases): settings.igf_eur_per_t (15 €/tCO2eq) × GWP, only for
--   GWP >= 150, at most 100 €/kg. Calculated by the engine; nothing stored per product.
-- * Each offer line says whether it charges the EU quota fee (quote_lines.pass_fee) and the IGF
--   (charge_igf). base_price is now the GAS price per kg (fee and IGF excluded). The Sale gets
--   gas + fee when charged (the IGF is a tax, not revenue). No offer was saved before this change.
-- * Quantity: number of packages × kg per package (qty = kg).
-- * Deposit per package (packaging_formats.deposit_eur): 12L 50 €, 27L 90 €, 61L 130 €.
-- * Freight per offer (quotes.freight_eur): settings.freight_eur (30 €) when the offer is under
--   settings.freight_free_from_kg (100 kg), otherwise included (0). Editable in each offer.

alter table public.settings
  add column igf_eur_per_t        numeric not null default 15  check (igf_eur_per_t >= 0),
  add column freight_eur          numeric not null default 30  check (freight_eur >= 0),
  add column freight_free_from_kg numeric not null default 100 check (freight_free_from_kg >= 0);

alter table public.packaging_formats
  add column deposit_eur numeric not null default 0 check (deposit_eur >= 0);
update public.packaging_formats set deposit_eur = 50  where code = 'CYL12';
update public.packaging_formats set deposit_eur = 90  where code = 'CYL27';
update public.packaging_formats set deposit_eur = 130 where code = 'CYL61';

alter table public.quotes
  add column freight_eur numeric not null default 0 check (freight_eur >= 0);

alter table public.quote_lines
  add column packages       numeric check (packages > 0),
  add column kg_per_package numeric check (kg_per_package > 0),
  add column charge_igf     boolean not null default false,
  add column igf_kg         numeric not null default 0 check (igf_kg >= 0);

comment on column public.quote_lines.base_price is 'gas price per kg, EU quota fee and IGF excluded';
comment on column public.quote_lines.pass_fee is 'the line charges the EU quota fee (fee_kg)';
comment on column public.quote_lines.charge_igf is 'the line charges the IGF (igf_kg)';

create or replace function public.confirm_quote(p_header jsonb, p_lines jsonb)
returns jsonb
language plpgsql
security definer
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
  if v_role is null or v_role not in ('admin', 'comercial', 'cotizador') then
    raise exception 'Only admin, comercial or cotizador can confirm a quote' using errcode = '42501';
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

  insert into quotes (number, company_id, language, incoterm, place, expected_date, notes, created_by,
                      freight_eur)
  values (
    v_number, v_company.id, coalesce(p_header ->> 'language', 'es'),
    nullif(p_header ->> 'incoterm', ''), nullif(p_header ->> 'place', ''), v_date,
    nullif(p_header ->> 'notes', ''), auth.uid(), coalesce((p_header ->> 'freight_eur')::numeric, 0)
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
                             cn_split, aerosol_pct, profit_kg, tco2eq, profit_cn,
                             packages, kg_per_package, charge_igf, igf_kg)
    values (
      v_quote, i, v_sale, (l ->> 'product_id')::uuid, nullif(l ->> 'format_code', ''),
      (l ->> 'qty')::numeric, (l ->> 'base_price')::numeric, coalesce((l ->> 'pass_fee')::boolean, false),
      coalesce((l ->> 'fee_kg')::numeric, 0), (l ->> 'cost_kg')::numeric,
      coalesce((l ->> 'royalty')::numeric, 0), coalesce((l ->> 'containers')::numeric, 0),
      coalesce((l ->> 'cost_per_container')::numeric, 0), coalesce(l -> 'cn_split', '{}'::jsonb),
      (l ->> 'aerosol_pct')::numeric, (l ->> 'profit_kg')::numeric, (l ->> 'tco2eq')::numeric,
      (l ->> 'profit_cn')::numeric,
      (l ->> 'packages')::numeric, (l ->> 'kg_per_package')::numeric,
      coalesce((l ->> 'charge_igf')::boolean, false), coalesce((l ->> 'igf_kg')::numeric, 0)
    );
  end loop;

  return jsonb_build_object('id', v_quote, 'number', v_number);
end;
$$;

revoke all on function public.confirm_quote(jsonb, jsonb) from public, anon;
grant execute on function public.confirm_quote(jsonb, jsonb) to authenticated;
