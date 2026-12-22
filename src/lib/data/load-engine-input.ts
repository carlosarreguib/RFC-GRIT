import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  EngineInput,
  Product,
  PurchaseInput,
  SaleInput,
  Settings,
  StatusDef,
  MarketDef,
} from "@/engine/types";
import type { Database } from "@/types/database";

type Client = SupabaseClient<Database>;

/** PostgREST returns at most 1000 rows per request (CLAUDE.md): read big tables page by page. */
export const PAGE_SIZE = 1000;

interface Page<T> {
  data: T[] | null;
  error: { message: string } | null;
  count: number | null;
}

/** Reads a whole table: the first page tells the total, the rest is fetched in parallel. */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const first = await page(0, PAGE_SIZE - 1);
  if (first.error) throw new Error(first.error.message);
  const rows = first.data ?? [];
  const total = first.count ?? rows.length;
  if (total <= PAGE_SIZE) return rows;

  const starts: number[] = [];
  for (let from = PAGE_SIZE; from < total; from += PAGE_SIZE) starts.push(from);
  const rest = await Promise.all(starts.map((from) => page(from, from + PAGE_SIZE - 1)));
  for (const p of rest) {
    if (p.error) throw new Error(p.error.message);
    rows.push(...(p.data ?? []));
  }
  return rows;
}

const fractions = (j: unknown): Record<string, number | null> => {
  const out: Record<string, number | null> = {};
  if (j && typeof j === "object" && !Array.isArray(j)) {
    for (const [k, v] of Object.entries(j)) out[k] = typeof v === "number" ? v : null;
  }
  return out;
};

/**
 * Loads every input table and maps it to the engine's input (names instead of ids).
 * Lines are ordered by creation, which equals the original row order after the Excel import.
 * Runs with whatever client it is given: the user's (RLS) or the admin one.
 */
export async function loadEngineInput(supabase: Client): Promise<EngineInput> {
  const [settingsRes, quotaRows, statusRows, marketRows, productRows, recipeRows, companyRows, repRows] =
    await Promise.all([
      supabase.from("settings").select("*").eq("id", 1).single(),
      supabase.from("quotas").select("year, quota_tco2eq").order("year"),
      supabase.from("statuses").select("name, basis, probability").order("name"),
      supabase.from("markets").select("name, channel").order("name"),
      fetchAll((f, t) =>
        supabase.from("products").select("*", { count: "exact" }).order("name").range(f, t),
      ),
      fetchAll((f, t) =>
        supabase
          .from("recipe_components")
          .select("*", { count: "exact" })
          .order("product_id")
          .order("component_product_id")
          .range(f, t),
      ),
      fetchAll((f, t) =>
        supabase.from("companies").select("id, name", { count: "exact" }).order("name").range(f, t),
      ),
      supabase.from("reps").select("id, code"),
    ]);

  if (settingsRes.error) throw new Error(settingsRes.error.message);
  for (const r of [quotaRows, statusRows, marketRows, repRows]) if (r.error) throw new Error(r.error.message);

  const settings: Settings = {
    openingDate: settingsRes.data.opening_date,
    currentMonthOverride: settingsRes.data.current_month_override,
    pipelineThreshold: settingsRes.data.pipeline_threshold,
    quotas: Object.fromEntries((quotaRows.data ?? []).map((q) => [q.year, q.quota_tco2eq])),
  };
  const statuses: StatusDef[] = (statusRows.data ?? []).map((s) => ({
    name: s.name,
    basis: s.basis,
    probability: s.probability,
  }));
  const markets: MarketDef[] = (marketRows.data ?? []).map((m) => ({ name: m.name, channel: m.channel }));

  const productName = new Map(productRows.map((p) => [p.id, p.name]));
  const recipes = new Map<string, Record<string, number>>();
  for (const r of recipeRows) {
    const name = productName.get(r.product_id);
    const component = productName.get(r.component_product_id);
    if (!name || !component) continue;
    (recipes.get(name) ?? recipes.set(name, {}).get(name)!)[component] = r.share;
  }
  const products: Product[] = productRows.map((p) => ({
    name: p.name,
    tradeName: p.trade_name,
    safetyClass: p.safety_class,
    category: p.category,
    isStock: p.is_stock,
    stockOrder: p.stock_order,
    splitEuCn: p.split_eu_cn,
    defaultEuPct: p.default_eu_pct,
    gwp: p.gwp_ar4,
    stdCost: p.std_cost_eur_kg,
    recipe: recipes.get(p.name) ?? {},
    aerosolGradeProduct: p.aerosol_grade_product_id
      ? (productName.get(p.aerosol_grade_product_id) ?? null)
      : null,
  }));

  const companyName = new Map(companyRows.map((c) => [c.id, c.name]));
  const repCode = new Map((repRows.data ?? []).map((r) => [r.id, r.code]));

  const [purchaseRows, saleRows] = await Promise.all([
    fetchAll((f, t) =>
      supabase.from("purchases").select("*", { count: "exact" }).order("created_at").order("id").range(f, t),
    ),
    fetchAll((f, t) =>
      supabase.from("sales").select("*", { count: "exact" }).order("created_at").order("id").range(f, t),
    ),
  ]);

  const purchases: PurchaseInput[] = purchaseRows.map((l) => ({
    id: l.id,
    type: l.type,
    rep: l.rep_id ? (repCode.get(l.rep_id) ?? null) : null,
    orderDate: l.order_date,
    deliveryDate: l.delivery_date,
    product: productName.get(l.product_id) ?? "",
    reclaimed: l.reclaimed,
    qty: l.qty,
    origin: l.origin,
    supplier: l.supplier_id ? (companyName.get(l.supplier_id) ?? null) : null,
    price: l.price,
    incoterm: l.incoterm,
    status: l.status,
    prob: l.prob,
    notes: l.notes,
    source: l.source,
    updatedAt: l.updated_at,
  }));

  const sales: SaleInput[] = saleRows.map((l) => ({
    id: l.id,
    type: l.type,
    rep: l.rep_id ? (repCode.get(l.rep_id) ?? null) : null,
    date: l.date,
    product: productName.get(l.product_id) ?? "",
    reclaimed: l.reclaimed,
    qty: l.qty,
    market: l.market,
    channel: l.channel,
    customer: l.customer_id ? (companyName.get(l.customer_id) ?? null) : null,
    price: l.price,
    incoterm: l.incoterm,
    status: l.status,
    prob: l.prob,
    euPct: fractions(l.eu_pct_by_component),
    aerosolPct: l.aerosol_pct,
    notes: l.notes,
    updatedAt: l.updated_at,
  }));

  return { settings, statuses, markets, products, purchases, sales };
}
