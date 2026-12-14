-- Phase 6 – replaces the whole recipe of a product in one transaction. Runs with the caller's
-- rights (security invoker): RLS keeps it admin-only, and the deferred constraint trigger rejects
-- recipes above 100 %.
create or replace function public.set_recipe(p_product_id uuid, p_items jsonb)
returns void
language plpgsql
set search_path = public
as $$
begin
  if not exists (select 1 from products where id = p_product_id) then
    raise exception 'Unknown product' using errcode = 'foreign_key_violation';
  end if;

  delete from recipe_components where product_id = p_product_id;

  insert into recipe_components (product_id, component_product_id, share)
  select p_product_id, x.component_id, x.share
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as x(component_id uuid, share numeric)
  where x.share > 0;
end;
$$;

revoke all on function public.set_recipe(uuid, jsonb) from public, anon;
grant execute on function public.set_recipe(uuid, jsonb) to authenticated;
