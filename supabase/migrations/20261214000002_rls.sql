-- Phase 3 – RLS, active on EVERY table. Permission matrix: docs/PLAN.md (single source: the
-- policies below; the app mirrors it in src/lib/permissions.ts).
-- Note: `current_role` is a reserved SQL word, so the helper is called `current_app_role()`.

-- ---------------------------------------------------------------------------
-- Helpers (security definer so that they can read profiles through RLS)
-- ---------------------------------------------------------------------------
create or replace function public.current_app_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active)
$$;

revoke all on function public.current_app_role() from public, anon;
revoke all on function public.is_active_user() from public, anon;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_active_user() to authenticated;

-- ---------------------------------------------------------------------------
-- Privileges: nothing for anon; authenticated users go through RLS
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
alter table public.statuses          enable row level security;
alter table public.markets           enable row level security;
alter table public.reps              enable row level security;
alter table public.incoterms         enable row level security;
alter table public.profiles          enable row level security;
alter table public.settings          enable row level security;
alter table public.quotas            enable row level security;
alter table public.companies         enable row level security;
alter table public.products          enable row level security;
alter table public.recipe_components enable row level security;
alter table public.purchases         enable row level security;
alter table public.sales             enable row level security;
alter table public.stock_alert_state enable row level security;
alter table public.alert_log         enable row level security;
alter table public.year_closes       enable row level security;

-- ---------------------------------------------------------------------------
-- Read: every active user sees all data
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'statuses', 'markets', 'reps', 'incoterms', 'profiles', 'settings', 'quotas', 'companies',
    'products', 'recipe_components', 'purchases', 'sales', 'stock_alert_state', 'year_closes'
  ] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_active_user())',
      t || '_select', t);
  end loop;
end $$;

-- the alert log contains recipients' emails: admin only
create policy alert_log_select on public.alert_log
  for select to authenticated using (public.current_app_role() = 'admin');

-- ---------------------------------------------------------------------------
-- Write: admin only (lists, products, recipes, settings, quotas, close, users)
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'statuses', 'markets', 'reps', 'incoterms', 'settings', 'quotas',
    'products', 'recipe_components', 'year_closes'
  ] loop
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.current_app_role() = ''admin'')',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.current_app_role() = ''admin'') with check (public.current_app_role() = ''admin'')',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.current_app_role() = ''admin'')',
      t || '_delete', t);
  end loop;
end $$;

-- profiles: admin manages everybody; any user may update their own row (a trigger below keeps
-- role / active / rep_id admin-only). Creation and deletion happen through the secret key.
create policy profiles_insert on public.profiles
  for insert to authenticated with check (public.current_app_role() = 'admin');
create policy profiles_update on public.profiles
  for update to authenticated
  using (public.current_app_role() = 'admin' or (id = auth.uid() and public.is_active_user()))
  with check (public.current_app_role() = 'admin' or (id = auth.uid() and public.is_active_user()));
create policy profiles_delete on public.profiles
  for delete to authenticated using (public.current_app_role() = 'admin');

create or replace function public.profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- secret-key / SQL-editor sessions have no auth.uid(): allowed
  if auth.uid() is null or public.current_app_role() = 'admin' then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.active is distinct from old.active
     or new.rep_id is distinct from old.rep_id
     or new.id is distinct from old.id then
    raise exception 'Only an admin can change role, active flag or sales rep.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------------------
-- Companies: admin, compras and comercial (not consulta)
-- ---------------------------------------------------------------------------
create policy companies_insert on public.companies
  for insert to authenticated
  with check (public.current_app_role() in ('admin', 'compras', 'comercial'));
create policy companies_update on public.companies
  for update to authenticated
  using (public.current_app_role() in ('admin', 'compras', 'comercial'))
  with check (public.current_app_role() in ('admin', 'compras', 'comercial'));
create policy companies_delete on public.companies
  for delete to authenticated
  using (public.current_app_role() in ('admin', 'compras', 'comercial'));

-- ---------------------------------------------------------------------------
-- Purchases: admin everything; compras Purchase + Adjustment (never Opening)
-- ---------------------------------------------------------------------------
create policy purchases_insert on public.purchases
  for insert to authenticated
  with check (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'compras' and type in ('Purchase', 'Adjustment'))
  );
create policy purchases_update on public.purchases
  for update to authenticated
  using (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'compras' and type in ('Purchase', 'Adjustment'))
  )
  with check (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'compras' and type in ('Purchase', 'Adjustment'))
  );
create policy purchases_delete on public.purchases
  for delete to authenticated
  using (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'compras' and type in ('Purchase', 'Adjustment'))
  );

-- ---------------------------------------------------------------------------
-- Sales: admin everything; comercial Sale; compras Adjustment
-- ---------------------------------------------------------------------------
create policy sales_insert on public.sales
  for insert to authenticated
  with check (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'comercial' and type = 'Sale')
    or (public.current_app_role() = 'compras' and type = 'Adjustment')
  );
create policy sales_update on public.sales
  for update to authenticated
  using (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'comercial' and type = 'Sale')
    or (public.current_app_role() = 'compras' and type = 'Adjustment')
  )
  with check (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'comercial' and type = 'Sale')
    or (public.current_app_role() = 'compras' and type = 'Adjustment')
  );
create policy sales_delete on public.sales
  for delete to authenticated
  using (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'comercial' and type = 'Sale')
    or (public.current_app_role() = 'compras' and type = 'Adjustment')
  );

-- stock_alert_state and alert_log have no write policies: only the secret key (cron job) writes.

-- Audit columns: authenticated writers always stamp themselves
create or replace function public.stamp_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;
create trigger purchases_audit before insert or update on public.purchases
  for each row execute function public.stamp_audit();
create trigger sales_audit before insert or update on public.sales
  for each row execute function public.stamp_audit();
