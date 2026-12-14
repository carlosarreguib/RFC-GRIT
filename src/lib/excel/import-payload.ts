import type { EngineInput } from "@/engine/types";
import type { CompanyRow, ParsedWorkbook } from "./parse";

/** JSON sent to the `import_excel_data` SQL function (names, not ids: the function resolves them). */
export interface ImportPayload {
  reset: boolean;
  settings: {
    opening_date: string;
    current_month_override: string | null;
    pipeline_threshold: number | null;
  };
  quotas: Array<{ year: number; quota_tco2eq: number | null }>;
  statuses: Array<{ name: string; basis: string; probability: number }>;
  markets: Array<{ name: string; channel: string }>;
  incoterms: string[];
  reps: string[];
  companies: Array<{ name: string; role: string | null; market: string | null }>;
  products: Array<{
    name: string;
    trade_name: string | null;
    category: string;
    is_stock: boolean;
    stock_order: number | null;
    split_eu_cn: boolean;
    default_eu_pct: number | null;
    gwp_ar4: number | null;
    std_cost_eur_kg: number | null;
    aerosol_grade: string | null;
  }>;
  recipes: Array<{ product: string; component: string; share: number }>;
  purchases: Array<Record<string, unknown>>;
  sales: Array<Record<string, unknown>>;
}

export interface Unresolved {
  kind: string;
  value: string;
  lines: number;
}

/**
 * Names used by purchases/sales/recipes that do not exist in the master lists. Products cannot be
 * imported without a match (the line would be lost) so the import refuses; the rest is reported.
 */
export function findUnresolved(parsed: ParsedWorkbook): Unresolved[] {
  const { input: i, lists } = parsed;
  const sets = {
    product: new Set(i.products.map((p) => p.name)),
    company: new Set(lists.companies.map((c) => c.name)),
    status: new Set(i.statuses.map((s) => s.name)),
    market: new Set(i.markets.map((m) => m.name)),
    incoterm: new Set(lists.incoterms),
    rep: new Set(lists.reps),
  };
  const counts = new Map<string, Unresolved>();
  const check = (kind: keyof typeof sets, value: string | null) => {
    if (!value || sets[kind].has(value)) return;
    const key = `${kind}|${value}`;
    const u = counts.get(key) ?? { kind, value, lines: 0 };
    u.lines++;
    counts.set(key, u);
  };
  for (const l of i.purchases) {
    check("product", l.product);
    check("company", l.supplier);
    check("status", l.status);
    check("incoterm", l.incoterm);
    check("rep", l.rep);
  }
  for (const l of i.sales) {
    check("product", l.product);
    check("company", l.customer);
    check("status", l.status);
    check("market", l.market);
    check("incoterm", l.incoterm);
    check("rep", l.rep);
  }
  for (const p of i.products) for (const c of Object.keys(p.recipe)) check("product", c);
  return [...counts.values()];
}

export function buildImportPayload(parsed: ParsedWorkbook, reset = false): ImportPayload {
  const { input: i, lists } = parsed;
  return {
    reset,
    settings: {
      opening_date: i.settings.openingDate,
      current_month_override: null,
      pipeline_threshold: i.settings.pipelineThreshold,
    },
    quotas: Object.entries(i.settings.quotas).map(([year, q]) => ({
      year: Number(year),
      quota_tco2eq: q,
    })),
    statuses: i.statuses.map((s) => ({ name: s.name, basis: s.basis, probability: s.probability })),
    markets: i.markets.map((m) => ({ name: m.name, channel: m.channel })),
    incoterms: lists.incoterms,
    reps: lists.reps,
    companies: lists.companies.map((c: CompanyRow) => ({
      name: c.name,
      role: c.role,
      market: c.market,
    })),
    products: i.products.map((p) => ({
      name: p.name,
      trade_name: p.tradeName,
      category: p.category,
      is_stock: p.isStock,
      stock_order: p.stockOrder,
      split_eu_cn: p.splitEuCn,
      default_eu_pct: p.defaultEuPct,
      gwp_ar4: p.gwp,
      std_cost_eur_kg: p.stdCost,
      aerosol_grade: p.aerosolGradeProduct,
    })),
    recipes: i.products.flatMap((p) =>
      Object.entries(p.recipe).map(([component, share]) => ({ product: p.name, component, share })),
    ),
    purchases: i.purchases.map((l) => ({
      type: l.type,
      rep: l.rep,
      order_date: l.orderDate,
      delivery_date: l.deliveryDate,
      product: l.product,
      reclaimed: l.reclaimed,
      qty: l.qty,
      origin: l.origin,
      supplier: l.supplier,
      price: l.price,
      incoterm: l.incoterm,
      status: l.status,
      prob: l.prob,
      notes: l.notes,
      source: l.source ?? null,
    })),
    sales: i.sales.map((l) => ({
      type: l.type,
      rep: l.rep,
      date: l.date,
      product: l.product,
      reclaimed: l.reclaimed,
      qty: l.qty,
      market: l.market,
      customer: l.customer,
      price: l.price,
      incoterm: l.incoterm,
      status: l.status,
      prob: l.prob,
      // only the components the user filled in; a missing key means "use the product default"
      eu_pct_by_component: Object.fromEntries(
        Object.entries(l.euPct).filter(([, v]) => v !== null && v !== undefined),
      ),
      aerosol_pct: l.aerosolPct,
      notes: l.notes,
    })),
  };
}

export type { EngineInput };
