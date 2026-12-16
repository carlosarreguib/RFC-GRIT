import type { Ctx } from "./context";
import type { Product, ProductCalc, PurchaseInput, SaleInput, StatusDef } from "./types";

export type IssueCode = "required" | "range" | "unknown";
export interface FieldIssue {
  field: string;
  code: IssueCode;
}

export const DATE_MIN = "2020-01-01";
export const DATE_MAX = "2040-12-31";

const blank = (x: unknown) => x === null || x === undefined || x === "";

/**
 * What the validators need to know about the master data. Small and serializable-friendly so the
 * same validation runs in the browser (live grid validation) and on the server (actions).
 */
export interface ValidationEnv {
  /** R-1234ze and its aerosol grade */
  zeProducts: Set<string>;
  /** does the product's recipe contain ze? */
  recipeHasZe: (product: string) => boolean;
  /** basis of a status name ("Forecast", …) */
  statusBasis: (status: string) => string | undefined;
}

export function validationEnv(products: Product[], statuses: StatusDef[]): ValidationEnv {
  const byName = new Map(products.map((p) => [p.name, p]));
  const zeProducts = new Set<string>();
  for (const p of products) {
    if (p.aerosolGradeProduct) {
      zeProducts.add(p.name);
      zeProducts.add(p.aerosolGradeProduct);
    }
  }
  const statusBasis = new Map(statuses.map((s) => [s.name, s.basis as string]));
  return {
    zeProducts,
    recipeHasZe: (product) =>
      Object.keys(byName.get(product)?.recipe ?? {}).some(
        (c) => !!byName.get(c)?.aerosolGradeProduct,
      ),
    statusBasis: (status) => statusBasis.get(status),
  };
}

/** Plain-data form of the environment (JSON-safe) to ship it to the browser. */
export interface ValidationData {
  zeProducts: string[];
  recipeHasZe: string[];
  statusBasis: Record<string, string>;
}

export function validationData(products: Product[], statuses: StatusDef[]): ValidationData {
  const env = validationEnv(products, statuses);
  return {
    zeProducts: [...env.zeProducts],
    recipeHasZe: products.filter((p) => env.recipeHasZe(p.name)).map((p) => p.name),
    statusBasis: Object.fromEntries(statuses.map((s) => [s.name, s.basis as string])),
  };
}

export function envFromData(d: ValidationData): ValidationEnv {
  const ze = new Set(d.zeProducts);
  const withZe = new Set(d.recipeHasZe);
  return {
    zeProducts: ze,
    recipeHasZe: (p) => withZe.has(p),
    statusBasis: (s) => d.statusBasis[s],
  };
}

export const envFromCtx = (ctx: Ctx): ValidationEnv =>
  validationEnv(ctx.input.products, ctx.input.statuses);

const asEnv = (e: Ctx | ValidationEnv): ValidationEnv => ("zeProducts" in e ? e : envFromCtx(e));

const inFraction = (x: number | null) => x === null || (x >= 0 && x <= 1);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const inDates = (d: string | null) =>
  d === null || (ISO_DATE.test(d) && d >= DATE_MIN && d <= DATE_MAX);
/** typed text that could not be parsed is kept as NaN so it shows up as an error, not as empty */
const notFinite = (x: number | null) => typeof x === "number" && !Number.isFinite(x);

/** DOMAIN_RULES §8 – validation of a purchase line (required fields and ranges). */
export function validatePurchase(l: PurchaseInput, ctxOrEnv: Ctx | ValidationEnv): FieldIssue[] {
  const env = asEnv(ctxOrEnv);
  const out: FieldIssue[] = [];
  const req = (field: string, value: unknown) =>
    blank(value) && out.push({ field, code: "required" });
  const ze = env.zeProducts;

  req("type", l.type);
  req("deliveryDate", l.deliveryDate);
  req("product", l.product);
  if (l.type !== "Opening") req("qty", l.qty);
  if (!ze.has(l.product)) req("origin", l.origin);
  if (l.type === "Opening" && ze.has(l.product)) req("price", l.price);
  if (l.type === "Purchase") {
    req("supplier", l.supplier);
    req("price", l.price);
    req("status", l.status);
  }
  // a purchase Adjustment is a stock correction: any kg, also 0 (WAC only) or negative
  if (l.qty !== null && l.type !== "Opening" && l.type !== "Adjustment" && !(l.qty > 0))
    out.push({ field: "qty", code: "range" });
  if (l.qty !== null && l.qty < 0 && l.type !== "Adjustment")
    out.push({ field: "qty", code: "range" });
  if (l.price !== null && l.price < 0) out.push({ field: "price", code: "range" });
  if (!inFraction(l.prob)) out.push({ field: "prob", code: "range" });
  if (!inDates(l.deliveryDate)) out.push({ field: "deliveryDate", code: "range" });
  if (!inDates(l.orderDate)) out.push({ field: "orderDate", code: "range" });
  for (const f of ["qty", "price", "prob"] as const) {
    if (notFinite(l[f]) && !out.some((i) => i.field === f)) out.push({ field: f, code: "range" });
  }
  return out;
}

/** DOMAIN_RULES §8 – validation of a sales line. */
export function validateSale(l: SaleInput, ctxOrEnv: Ctx | ValidationEnv): FieldIssue[] {
  const env = asEnv(ctxOrEnv);
  const out: FieldIssue[] = [];
  const req = (field: string, value: unknown) =>
    blank(value) && out.push({ field, code: "required" });
  const ze = env.zeProducts;

  req("type", l.type);
  req("date", l.date);
  req("product", l.product);
  req("qty", l.qty);
  req("market", l.market);
  if (env.recipeHasZe(l.product) && !ze.has(l.product)) req("aerosolPct", l.aerosolPct);
  if (l.type !== "Adjustment") req("status", l.status);
  const forecast = l.status !== null && env.statusBasis(l.status) === "Forecast";
  if (l.type !== "Adjustment" && !forecast) {
    req("customer", l.customer);
    req("price", l.price);
  }
  if (l.qty !== null && !(l.qty > 0)) out.push({ field: "qty", code: "range" });
  if (l.price !== null && l.price < 0) out.push({ field: "price", code: "range" });
  if (!inFraction(l.prob)) out.push({ field: "prob", code: "range" });
  if (!inFraction(l.aerosolPct)) out.push({ field: "aerosolPct", code: "range" });
  for (const v of Object.values(l.euPct))
    if (!inFraction(v)) out.push({ field: "euPct", code: "range" });
  if (!inDates(l.date)) out.push({ field: "date", code: "range" });
  for (const f of ["qty", "price", "prob", "aerosolPct"] as const) {
    if (notFinite(l[f]) && !out.some((i) => i.field === f)) out.push({ field: f, code: "range" });
  }
  return out;
}

export interface QualityReport {
  purchasesWithMissing: string[];
  salesWithMissing: string[];
  totalLinesToReview: number;
  productsRecipeNot100: string[];
}

/** DOMAIN_RULES §5.6 */
export function computeQuality(ctx: Ctx, calcs: Map<string, ProductCalc>): QualityReport {
  const hasRequired = (issues: FieldIssue[]) => issues.some((i) => i.code === "required");
  const env = envFromCtx(ctx);
  const purchasesWithMissing = ctx.input.purchases
    .filter((l) => hasRequired(validatePurchase(l, env)))
    .map((l) => l.id);
  const salesWithMissing = ctx.input.sales
    .filter((l) => hasRequired(validateSale(l, env)))
    .map((l) => l.id);
  const productsRecipeNot100 = ctx.input.products
    .filter((p) => Number((calcs.get(p.name)?.recipeTotal ?? 1).toFixed(6)) !== 1)
    .map((p) => p.name);
  return {
    purchasesWithMissing,
    salesWithMissing,
    totalLinesToReview: purchasesWithMissing.length + salesWithMissing.length,
    productsRecipeNot100,
  };
}
