import type { Product } from "./types";

/**
 * DOMAIN_RULES §12 – quotation tool. Pure functions: the calculator runs them in the browser
 * while the user types, and the server runs them again when an offer is confirmed.
 */

/** Below this recipe share a component without cost counts as 0 (same threshold as R11). */
const MISSING_COST_THRESHOLD = 0.05;

/** IGF (Spanish tax on fluorinated gases): only gases with GWP ≥ 150, at most 100 €/kg. */
export const IGF_MIN_GWP = 150;
export const IGF_MAX_EUR_KG = 100;

export interface QuoteCost {
  costEu: number | null;
  costCn: number | null;
}

export interface QuoteParams {
  /** € per tCO2eq: fee €/kg = GWP × value / 1000 */
  feePerTonne: number;
  /** IGF, € per tCO2eq (15): IGF €/kg = GWP × value / 1000, see IGF_MIN_GWP / IGF_MAX_EUR_KG */
  igfPerTonne: number;
}

export interface QuoteLineInput {
  product: string;
  /** kg = number of packages × kg per package */
  qty: number | null;
  /** gas price per kg, EU quota fee and IGF excluded (null = not filled in yet) */
  gasPrice: number | null;
  /** the line charges the EU quota fee to the customer */
  chargeFee: boolean;
  /** the line charges the IGF to the customer */
  chargeIgf: boolean;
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
  /** EU quota fee and IGF of the product, €/kg (whether charged or not) */
  feeKg: number;
  igfKg: number;
  /** what the line charges of each, €/kg (0 when its box is not ticked) */
  feeCharged: number;
  igfCharged: number;
  /** sale price per kg: gas + fee charged (the IGF is a tax, not revenue) */
  priceKg: number | null;
  /** what the customer pays per kg: gas + fee charged + IGF charged */
  customerPriceKg: number | null;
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
export const quotaFeeKg = (p: Product, params: Pick<QuoteParams, "feePerTonne">) =>
  (n(p.gwp) * params.feePerTonne) / 1000;

/** IGF of a product, €/kg: GWP × rate / 1000 when GWP ≥ 150, capped at 100 €/kg; else 0. */
export function igfKg(p: Pick<Product, "gwp">, params: Pick<QuoteParams, "igfPerTonne">): number {
  const gwp = n(p.gwp);
  if (gwp < IGF_MIN_GWP) return 0;
  return Math.min((gwp * params.igfPerTonne) / 1000, IGF_MAX_EUR_KG);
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
    igfKg: 0,
    feeCharged: 0,
    igfCharged: 0,
    priceKg: null,
    customerPriceKg: null,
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
  const igf = igfKg(p, params);
  const feeCharged = line.chargeFee ? feeKg : 0;
  const igfCharged = line.chargeIgf ? igf : 0;
  const missingCost: string[] = [];
  let costKg: number | null = 0;
  let tco2PerKg = 0;
  let profitCnPerKg: number | null = line.gasPrice === null ? null : 0;
  const components = quoteRecipe(p).map(({ component, share }): QuoteComponent => {
    const c = costs.get(component);
    const costEu = c?.costEu ?? null;
    const costCn = c?.costCn ?? null;
    const canCn = costCn !== null;
    const requested = line.cnPct[component];
    const cnPct = canCn ? clamp01(typeof requested === "number" ? requested : 0) : 0;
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
      profitCnPerKg += share * cnPct * (n(line.gasPrice) - n(costCn));

    return { component, share, gwp, costEu, costCn, canCn, cnPct, costKg: contribution };
  });
  if (missingCost.length > 0) costKg = null;

  const priceKg = line.gasPrice === null ? null : line.gasPrice + feeCharged;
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
    igfKg: igf,
    feeCharged,
    igfCharged,
    priceKg,
    customerPriceKg: priceKg === null ? null : priceKg + igfCharged,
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

/** kg of a line: number of packages × kg per package (null while either is missing). */
export function packagesKg(packages: number | null, kgPerPackage: number | null): number | null {
  return typeof packages === "number" && typeof kgPerPackage === "number"
    ? packages * kgPerPackage
    : null;
}

export interface FreightParams {
  /** freight charged to small orders, € */
  freightEur: number;
  /** from this many kg the freight is included */
  freightFreeFromKg: number;
}

/** Default freight of an offer: `freightEur` under `freightFreeFromKg` kg, otherwise included (0). */
export const defaultFreight = (totalKg: number, p: FreightParams) =>
  totalKg > 0 && totalKg < p.freightFreeFromKg ? p.freightEur : 0;

export interface PackageDeposit {
  formatCode: string;
  packages: number;
  /** deposit per package, € */
  unitEur: number;
  amount: number;
}

/**
 * Deposit of the returnable packages of an offer, per package type: total number of packages of
 * each format with a deposit, in the order of `formats`.
 */
export function packageDeposits(
  lines: Array<{ formatCode: string | null; packages: number | null }>,
  formats: Array<{ code: string; depositEur: number }>,
): PackageDeposit[] {
  const count = new Map<string, number>();
  for (const l of lines)
    if (l.formatCode && typeof l.packages === "number" && l.packages > 0)
      count.set(l.formatCode, (count.get(l.formatCode) ?? 0) + l.packages);
  return formats
    .filter((f) => f.depositEur > 0 && (count.get(f.code) ?? 0) > 0)
    .map((f) => {
      const packages = count.get(f.code)!;
      return {
        formatCode: f.code,
        packages,
        unitEur: f.depositEur,
        amount: packages * f.depositEur,
      };
    });
}
