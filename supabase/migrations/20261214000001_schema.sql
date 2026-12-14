-- Phase 3 – schema. Only INPUT data is stored; everything calculated lives in src/engine.
-- Business time zone: Europe/Madrid. Month dates are `date` (first day of the month by convention).

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'compras', 'comercial', 'consulta');
create type public.status_basis as enum ('Pipeline', 'Forecast', 'Confirmed', 'Lost');
create type public.channel_kind as enum ('Integration', 'Distribution');
create type public.company_role as enum ('Customer', 'Supplier', 'Both');
create type public.product_category as enum ('HFC', 'HFO', 'HC', 'Others');
create type public.origin_kind as enum ('EU', 'CN');
create type public.purchase_type as enum ('Purchase', 'Opening', 'Adjustment');
create type public.sale_type as enum ('Sale', 'Adjustment');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- every value of a jsonb object is a number between 0 and 1
create or replace function public.jsonb_all_fractions(j jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(j) = 'object'
     and not exists (
       select 1
       from jsonb_each(j) e
       where jsonb_typeof(e.value) <> 'number'
          or (e.value #>> '{}')::numeric < 0
          or (e.value #>> '{}')::numeric > 1
     );
$$;

-- ---------------------------------------------------------------------------
-- Lists
-- ---------------------------------------------------------------------------
create table public.statuses (
  name        text primary key,
  basis       public.status_basis not null,
  probability numeric not null check (probability between 0 and 1)
);

create table public.markets (
  name    text primary key,
  channel public.channel_kind not null
);

create table public.reps (
  id     uuid primary key default gen_random_uuid(),
  code   text not null unique,
  name   text,
  active boolean not null default true
);

create table public.incoterms (
  code text primary key
);

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text,
  role          public.user_role not null default 'consulta',
  rep_id        uuid references public.reps (id) on delete set null,
  locale        text not null default 'es' check (locale in ('es', 'en')),
  alerts_opt_in boolean not null default false,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Settings and quotas
-- ---------------------------------------------------------------------------
create table public.settings (
  id                     smallint primary key default 1 check (id = 1),
  opening_date           date not null check (opening_date between date '2020-01-01' and date '2040-12-31'),
  current_month_override date check (current_month_override between date '2020-01-01' and date '2040-12-31'),
  pipeline_threshold     numeric check (pipeline_threshold between 0 and 1),
  updated_at             timestamptz not null default now()
);
create trigger settings_updated_at before update on public.settings
  for each row execute function public.set_updated_at();

create table public.quotas (
  year          integer primary key check (year between 2020 and 2040),
  quota_tco2eq  numeric check (quota_tco2eq >= 0),
  updated_at    timestamptz not null default now()
);
create trigger quotas_updated_at before update on public.quotas
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Companies
-- ---------------------------------------------------------------------------
create table public.companies (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  role       public.company_role,
  market     text references public.markets (name) on update cascade on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger companies_updated_at before update on public.companies
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Products and recipes
-- ---------------------------------------------------------------------------
create table public.products (
  id                        uuid primary key default gen_random_uuid(),
  name                      text not null unique,
  trade_name                text,
  category                  public.product_category not null,
  is_stock                  boolean not null default false,
  -- display order of stock positions in the RFC (null = after the ordered ones)
  stock_order               integer,
  split_eu_cn               boolean not null default false,
  default_eu_pct            numeric check (default_eu_pct between 0 and 1),
  gwp_ar4                   numeric check (gwp_ar4 >= 0),
  std_cost_eur_kg           numeric check (std_cost_eur_kg >= 0),
  -- aerosol grade of this product (R-1234ze -> R-1234ze (A))
  aerosol_grade_product_id  uuid references public.products (id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  check (aerosol_grade_product_id is distinct from id)
);
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

create table public.recipe_components (
  product_id            uuid not null references public.products (id) on delete cascade,
  component_product_id  uuid not null references public.products (id) on delete restrict,
  share                 numeric not null check (share between 0 and 1),
  primary key (product_id, component_product_id)
);

-- the shares of a recipe never exceed 100 % (the rest is the product itself, "Self %")
create or replace function public.check_recipe_total()
returns trigger
language plpgsql
as $$
declare
  total numeric;
begin
  select coalesce(sum(share), 0) into total
  from public.recipe_components
  where product_id = new.product_id;
  if total > 1.000001 then
    raise exception 'Recipe of product % exceeds 100 %% (%).', new.product_id, round(total * 100, 4)
      using errcode = 'check_violation';
  end if;
  return null;
end;
$$;
create constraint trigger recipe_total_max
  after insert or update on public.recipe_components
  deferrable initially deferred
  for each row execute function public.check_recipe_total();

-- ---------------------------------------------------------------------------
-- Purchases (input columns only)
-- ---------------------------------------------------------------------------
create table public.purchases (
  id            uuid primary key default gen_random_uuid(),
  type          public.purchase_type not null,
  rep_id        uuid references public.reps (id) on delete set null,
  order_date    date check (order_date between date '2020-01-01' and date '2040-12-31'),
  delivery_date date check (delivery_date between date '2020-01-01' and date '2040-12-31'),
  product_id    uuid not null references public.products (id) on delete restrict,
  reclaimed     boolean not null default false,
  -- null only for Opening lines whose inventory is still pending
  qty           numeric check (qty >= 0),
  origin        public.origin_kind,
  supplier_id   uuid references public.companies (id) on delete restrict,
  price         numeric check (price >= 0),
  incoterm      text references public.incoterms (code) on update cascade on delete set null,
  status        text references public.statuses (name) on update cascade on delete restrict,
  prob          numeric check (prob between 0 and 1),
  notes         text,
  source        text,
  created_by    uuid references auth.users (id) on delete set null,
  updated_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (qty is not null or type = 'Opening')
);
create index purchases_delivery_date_idx on public.purchases (delivery_date);
create index purchases_product_idx on public.purchases (product_id);
create trigger purchases_updated_at before update on public.purchases
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Sales (input columns only)
-- ---------------------------------------------------------------------------
create table public.sales (
  id                  uuid primary key default gen_random_uuid(),
  type                public.sale_type not null,
  rep_id              uuid references public.reps (id) on delete set null,
  date                date check (date between date '2020-01-01' and date '2040-12-31'),
  product_id          uuid not null references public.products (id) on delete restrict,
  reclaimed           boolean not null default false,
  qty                 numeric check (qty >= 0),
  market              text references public.markets (name) on update cascade on delete restrict,
  customer_id         uuid references public.companies (id) on delete restrict,
  price               numeric check (price >= 0),
  incoterm            text references public.incoterms (code) on update cascade on delete set null,
  status              text references public.statuses (name) on update cascade on delete restrict,
  prob                numeric check (prob between 0 and 1),
  -- {"R-134a": 0.5, ...}: % EU per split component (0–1); missing key = component default
  eu_pct_by_component jsonb not null default '{}'::jsonb check (public.jsonb_all_fractions(eu_pct_by_component)),
  aerosol_pct         numeric check (aerosol_pct between 0 and 1),
  notes               text,
  created_by          uuid references auth.users (id) on delete set null,
  updated_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index sales_date_idx on public.sales (date);
create index sales_product_idx on public.sales (product_id);
create index sales_customer_idx on public.sales (customer_id);
create trigger sales_updated_at before update on public.sales
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Alerts and year close
-- ---------------------------------------------------------------------------
create table public.stock_alert_state (
  position         text primary key,
  first_break_month date,
  min_stock        numeric,
  min_month        date,
  updated_at       timestamptz not null default now()
);
create trigger stock_alert_state_updated_at before update on public.stock_alert_state
  for each row execute function public.set_updated_at();

create table public.alert_log (
  id        uuid primary key default gen_random_uuid(),
  sent_at   timestamptz not null default now(),
  recipient text not null,
  kind      text not null,
  payload   jsonb,
  ok        boolean not null default true,
  error     text
);

create table public.year_closes (
  id                  uuid primary key default gen_random_uuid(),
  year                integer not null,
  opening_date_before date not null,
  opening_date_after  date not null,
  snapshot            jsonb not null,
  created_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  undone_at           timestamptz
);

-- ---------------------------------------------------------------------------
-- Profile for every new auth user. The role comes from app_metadata (only settable with the
-- secret/service key), never from user_metadata (editable by the user).
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.user_role;
begin
  begin
    r := coalesce(new.raw_app_meta_data ->> 'role', 'consulta')::public.user_role;
  exception when invalid_text_representation then
    r := 'consulta';
  end;
  insert into public.profiles (id, full_name, role)
  values (new.id, new.raw_user_meta_data ->> 'full_name', r);
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
