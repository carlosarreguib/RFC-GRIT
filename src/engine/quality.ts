import type { Ctx } from "./context";
import type { ProductCalc, PurchaseInput, SaleInput } from "./types";

export type IssueCode = "required" | "range";
export interface FieldIssue {
  field: string;
  code: IssueCode;
}

export const DATE_MIN = "2020-01-01";
export const DATE_MAX = "2040-12-31";

const blank = (x: unknown) => x === null || x === undefined || x === "";

function zeProducts(ctx: Ctx): Set<string> {
  const s = new Set<string>();
  for (const p of ctx.input.products) {
    if (p.aerosolGradeProduct) {
      s.add(p.name);
      s.add(p.aerosolGradeProduct);
    }
  }
  return s;
}

function recipeHasZe(ctx: Ctx, product: string): boolean {
  return (ctx.stockRecipe.get(product) ?? []).some(
    ({ component }) => !!ctx.products.get(component)?.aerosolGradeProduct,
  );
}

const inFraction = (x: number | null) => x === null || (x >= 0 && x <= 1);
const inDates = (d: string | null) => d === null || (d >= DATE_MIN && d <= DATE_MAX);

/** DOMAIN_RULES §8 – validation of a purchase line (required fields and ranges). */
export function validatePurchase(l: PurchaseInput, ctx: Ctx): FieldIssue[] {
  const out: FieldIssue[] = [];
  const req = (field: string, value: unknown) =>
    blank(value) && out.push({ field, code: "required" });
  const ze = zeProducts(ctx);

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
  if (l.qty !== null && l.type !== "Opening" && !(l.qty > 0))
    out.push({ field: "qty", code: "range" });
  if (l.qty !== null && l.qty < 0) out.push({ field: "qty", code: "range" });
  if (l.price !== null && l.price < 0) out.push({ field: "price", code: "range" });
  if (!inFraction(l.prob)) out.push({ field: "prob", code: "range" });
  if (!inDates(l.deliveryDate)) out.push({ field: "deliveryDate", code: "range" });
  if (!inDates(l.orderDate)) out.push({ field: "orderDate", code: "range" });
  return out;
}

/** DOMAIN_RULES §8 – validation of a sales line. */
export function validateSale(l: SaleInput, ctx: Ctx): FieldIssue[] {
  const out: FieldIssue[] = [];
  const req = (field: string, value: unknown) =>
    blank(value) && out.push({ field, code: "required" });
  const ze = zeProducts(ctx);

  req("type", l.type);
  req("date", l.date);
  req("product", l.product);
  req("qty", l.qty);
  req("market", l.market);
  if (recipeHasZe(ctx, l.product) && !ze.has(l.product)) req("aerosolPct", l.aerosolPct);
  if (l.type !== "Adjustment") req("status", l.status);
  const forecast = l.status !== null && ctx.statuses.get(l.status)?.basis === "Forecast";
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
  const purchasesWithMissing = ctx.input.purchases
    .filter((l) => hasRequired(validatePurchase(l, ctx)))
    .map((l) => l.id);
  const salesWithMissing = ctx.input.sales
    .filter((l) => hasRequired(validateSale(l, ctx)))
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
