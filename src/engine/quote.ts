import type { Product } from "./types";

/**
 * DOMAIN_RULES §12 – quotation tool. Pure functions: the calculator runs them in the browser
 * while the user types, and the server runs them again when an offer is confirmed.
 */

/** Below this recipe share a component without cost counts as 0 (same threshold as R11). */
const MISSING_COST_THRESHOLD = 0.05;

export interface QuoteCost {
  costEu: number | null;
  costCn: number | null;
  /** share produced in China proposed for the component (0–1) */
  defaultCnPct: number;
}

export interface QuoteParams {
  /** € per tCO2eq: fee €/kg = GWP × value / 1000 */
  feePerTonne: number;
}

export interface QuoteLineInput {
  product: string;
  qty: number | null;
  /** price per kg the customer pays, EU quota fee included (null = not filled in yet) */
  price: number | null;
  royalty: number;
  containers: number;
  costPerContainer: number;
  /** component → % produced in China (0–1); missing = the component's default */
  cnPct: Record<string, number>;
  include: boolean;
}

export interface QuoteComponent {
  component: string;
  share: number;
  gwp: number;
  costEu: number | null;
  costCn: number | null;
  /** the component can come from China (it has a CN cost) */
  canCn: boolean;
  /** effective % CN (0 when the component has no CN cost) */
  cnPct: number;
  /** contribution to the cost per kg; null = missing cost */
  costKg: number | null;
}

export interface QuoteLineResult {
  components: QuoteComponent[];
  /** components with share ≥ 5 % whose cost is missing in the origin used */
  missingCost: string[];
  costKg: number | null;
  feeKg: number;
  priceKg: number | null;
  profitKg: number | null;
  profitPct: number | null;
  revenue: number;
  cost: number | null;
  shipment: number;
  profit: number | null;
  tco2eq: number;
  profitCn: number | null;
  eurPerTco2eq: number | null;
}

export interface QuoteTotals {
  lines: number;
  qty: number;
  revenue: number;
  cost: number | null;
  shipment: number;
  profit: number | null;
  profitPct: number | null;
  tco2eq: number;
  profitCn: number | null;
  eurPerTco2eq: number | null;
}

const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Recipe of a product as quotation components: its shares plus `self_pct` (the product itself,
 * R11), so a single-gas product is 100 % itself.
 */
export function quoteRecipe(p: Product): Array<{ component: string; share: number }> {
  const out = Object.entries(p.recipe)
    .filter(([, share]) => share > 0)
    .map(([component, share]) => ({ component, share }));
  const self = Math.max(0, 1 - out.reduce((a, c) => a + c.share, 0));
  if (self > 1e-9) {
    const existing = out.find((c) => c.component === p.name);
    if (existing) existing.share += self;
    else out.push({ component: p.name, share: self });
  }
  return out;
}

/** EU quota fee of a product, €/kg. */
export const quotaFeeKg = (p: Product, params: QuoteParams) =>
  (n(p.gwp) * params.feePerTonne) / 1000;

/** Default % CN of a component: the cost table's default, only when it has a CN cost. */
export function defaultCnPct(cost: QuoteCost | undefined): number {
  if (!cost || cost.costCn === null) return 0;
  // a component with only a CN cost always comes from China
  if (cost.costEu === null) return 1;
  return clamp01(cost.defaultCnPct);
}

export function quoteLine(
  line: QuoteLineInput,
  products: Map<string, Product>,
  costs: Map<string, QuoteCost>,
  params: QuoteParams,
): QuoteLineResult {
  const p = products.get(line.product);
  const qty = n(line.qty);
  const empty: QuoteLineResult = {
    components: [],
    missingCost: [],
    costKg: null,
    feeKg: 0,
    priceKg: null,
    profitKg: null,
    profitPct: null,
    revenue: 0,
    cost: null,
    shipment: 0,
    profit: null,
    tco2eq: 0,
    profitCn: null,
    eurPerTco2eq: null,
  };
  if (!p) return empty;

  const feeKg = quotaFeeKg(p, params);
  const missingCost: string[] = [];
  let costKg: number | null = 0;
  let tco2PerKg = 0;
  let profitCnPerKg: number | null = line.price === null ? null : 0;
  const components = quoteRecipe(p).map(({ component, share }): QuoteComponent => {
    const c = costs.get(component);
    const costEu = c?.costEu ?? null;
    const costCn = c?.costCn ?? null;
    const canCn = costCn !== null;
    const requested = line.cnPct[component];
    const cnPct = canCn ? clamp01(typeof requested === "number" ? requested : defaultCnPct(c)) : 0;
    const euPct = 1 - cnPct;
    const gwp = n(products.get(component)?.gwp);

    let part: number | null = 0;
    if (euPct > 0) part = costEu === null ? null : part! + euPct * costEu;
    if (cnPct > 0 && part !== null) part = costCn === null ? null : part + cnPct * costCn;
    const contribution = part === null ? null : share * part;
    if (contribution === null) {
      if (share >= MISSING_COST_THRESHOLD) missingCost.push(component);
    } else if (costKg !== null) costKg += contribution;

    tco2PerKg += (gwp * share * cnPct) / 1000;
    if (profitCnPerKg !== null && cnPct > 0)
      profitCnPerKg += share * cnPct * (n(line.price) - feeKg - n(costCn));

    return { component, share, gwp, costEu, costCn, canCn, cnPct, costKg: contribution };
  });
  if (missingCost.length > 0) costKg = null;

  const priceKg = line.price;
  const shipment = n(line.containers) * n(line.costPerContainer);
  const shippingKg = qty > 0 ? shipment / qty : 0;
  const profitKg =
    priceKg === null || costKg === null ? null : priceKg - costKg - n(line.royalty) - shippingKg;
  const tco2eq = qty * tco2PerKg;
  const profitCn = profitCnPerKg === null ? null : qty * profitCnPerKg;

  return {
    components,
    missingCost,
    costKg,
    feeKg,
    priceKg,
    profitKg,
    profitPct: profitKg === null || !priceKg ? null : profitKg / priceKg,
    revenue: priceKg === null ? 0 : qty * priceKg,
    cost: costKg === null ? null : qty * (costKg + n(line.royalty)),
    shipment,
    profit: profitKg === null ? null : qty * profitKg,
    tco2eq,
    profitCn,
    eurPerTco2eq: profitCn === null || tco2eq === 0 ? null : profitCn / tco2eq,
  };
}

/** Totals of the offer: only the lines marked "include" (every column, same criterion). */
export function quoteTotals(
  lines: Array<{ input: QuoteLineInput; result: QuoteLineResult }>,
): QuoteTotals {
  const inc = lines.filter((l) => l.input.include);
  const sum = (f: (l: (typeof inc)[number]) => number) => inc.reduce((a, l) => a + f(l), 0);
  const anyNull = (f: (l: (typeof inc)[number]) => number | null) => inc.some((l) => f(l) === null);
  const revenue = sum((l) => l.result.revenue);
  const profit = anyNull((l) => l.result.profit) ? null : sum((l) => l.result.profit!);
  const tco2eq = sum((l) => l.result.tco2eq);
  const profitCn = anyNull((l) => l.result.profitCn) ? null : sum((l) => l.result.profitCn!);
  return {
    lines: inc.length,
    qty: sum((l) => n(l.input.qty)),
    revenue,
    cost: anyNull((l) => l.result.cost) ? null : sum((l) => l.result.cost!),
    shipment: sum((l) => l.result.shipment),
    profit,
    profitPct: profit === null || revenue === 0 ? null : profit / revenue,
    tco2eq,
    profitCn,
    eurPerTco2eq: profitCn === null || tco2eq === 0 ? null : profitCn / tco2eq,
  };
}

/**
 * % EU per split component for the Sale created from a quote line (eu_pct_by_component):
 * 1 − % CN of every split stock component of the recipe.
 */
export function saleEuPct(
  result: QuoteLineResult,
  products: Map<string, Product>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of result.components) {
    if (products.get(c.component)?.splitEuCn) out[c.component] = 1 - c.cnPct;
  }
  return out;
}
