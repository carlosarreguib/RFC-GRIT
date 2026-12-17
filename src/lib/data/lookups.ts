import "server-only";
import { validationData, type Product, type StatusDef, type ValidationData } from "@/engine";
import { createClient } from "@/lib/supabase/server";
import type { RefSets } from "./row-validation";

export interface Lookups {
  productId: Map<string, string>;
  companyId: Map<string, string>;
  repId: Map<string, string>;
  refs: RefSets;
  validation: ValidationData;
}

/** Small master tables the write actions need (names -> ids, validation environment). */
export async function loadLookups(): Promise<Lookups> {
  const supabase = await createClient();
  const [products, recipes, companies, reps, statuses, markets, incoterms] = await Promise.all([
    supabase.from("products").select("id, name, aerosol_grade_product_id"),
    supabase.from("recipe_components").select("product_id, component_product_id"),
    supabase.from("companies").select("id, name"),
    supabase.from("reps").select("id, code"),
    supabase.from("statuses").select("name, basis, probability"),
    supabase.from("markets").select("name"),
    supabase.from("incoterms").select("code"),
  ]);
  for (const r of [products, recipes, companies, reps, statuses, markets, incoterms]) {
    if (r.error) throw new Error(r.error.message);
  }
  const nameOf = new Map((products.data ?? []).map((p) => [p.id, p.name]));
  const recipe = new Map<string, Record<string, number>>();
  for (const rc of recipes.data ?? []) {
    const p = nameOf.get(rc.product_id);
    const c = nameOf.get(rc.component_product_id);
    if (p && c) (recipe.get(p) ?? recipe.set(p, {}).get(p)!)[c] = 1;
  }
  const productList: Product[] = (products.data ?? []).map((p) => ({
    name: p.name,
    tradeName: null,
    safetyClass: null,
    category: "Others",
    isStock: false,
    stockOrder: null,
    splitEuCn: false,
    defaultEuPct: null,
    gwp: null,
    stdCost: null,
    recipe: recipe.get(p.name) ?? {},
    aerosolGradeProduct: p.aerosol_grade_product_id ? (nameOf.get(p.aerosol_grade_product_id) ?? null) : null,
  }));
  const statusList: StatusDef[] = (statuses.data ?? []).map((s) => ({
    name: s.name,
    basis: s.basis,
    probability: s.probability,
  }));
  return {
    productId: new Map((products.data ?? []).map((p) => [p.name, p.id])),
    companyId: new Map((companies.data ?? []).map((c) => [c.name, c.id])),
    repId: new Map((reps.data ?? []).map((r) => [r.code, r.id])),
    refs: {
      products: new Set((products.data ?? []).map((p) => p.name)),
      companies: new Set((companies.data ?? []).map((c) => c.name)),
      reps: new Set((reps.data ?? []).map((r) => r.code)),
      statuses: new Set(statusList.map((s) => s.name)),
      markets: new Set((markets.data ?? []).map((m) => m.name)),
      incoterms: new Set((incoterms.data ?? []).map((i) => i.code)),
    },
    validation: validationData(productList, statusList),
  };
}
