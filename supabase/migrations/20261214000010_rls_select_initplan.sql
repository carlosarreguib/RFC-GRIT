-- Phase 11 – performance only, same rule: "every active user reads everything".
-- `using (public.is_active_user())` is evaluated once per row (7,000+ sales and purchases make a
-- full read take seconds). Wrapping the call in a scalar sub-select turns it into an InitPlan that
-- Postgres evaluates once per query. Access is unchanged (covered by tests/rls/rls.test.ts).
do $$
declare
  t text;
begin
  foreach t in array array[
    'statuses', 'markets', 'reps', 'incoterms', 'profiles', 'settings', 'quotas', 'companies',
    'products', 'recipe_components', 'purchases', 'sales', 'year_closes'
  ] loop
    execute format('drop policy %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select public.is_active_user()))',
      t || '_select', t);
  end loop;
end $$;
