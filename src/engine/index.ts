import { buildContext, type Ctx } from "./context";
import { applySaleCosts, computeCostRefs, computeProductCalcs } from "./costing";
import { computePurchaseLines, computeSaleLines } from "./lines";
import { buildMovements } from "./movements";
import { computeQuality, type QualityReport } from "./quality";
import { computeRfc } from "./rfc";
import type {
  EngineInput,
  EngineOptions,
  Movement,
  ProductCalc,
  PurchaseLine,
  RfcResult,
  SaleLine,
} from "./types";

export interface EngineResult {
  currentMonth: string;
  input: EngineInput;
  purchases: PurchaseLine[];
  sales: SaleLine[];
  rfc: RfcResult;
  productCalcs: Map<string, ProductCalc>;
  movements: Movement[];
  quality: QualityReport;
  /** ze products (refrigerant + aerosol grade), used by the Purchase Forecast */
  zeProducts: Set<string>;
  ctx: Ctx;
}

/** Pure, deterministic engine: all calculated results from the input data. */
export function runEngine(input: EngineInput, options: EngineOptions): EngineResult {
  const ctx = buildContext(input, options);
  const purchases = computePurchaseLines(input.purchases, ctx);
  const salesRaw = computeSaleLines(input.sales, ctx);
  const rfc = computeRfc(ctx, purchases, salesRaw);
  const costRefs = computeCostRefs(ctx, purchases);
  const productCalcs = computeProductCalcs(ctx, costRefs);
  const sales = applySaleCosts(ctx, salesRaw, rfc, productCalcs);
  const movements = buildMovements(purchases, sales);
  const quality = computeQuality(ctx, productCalcs);

  const zeProducts = new Set<string>();
  for (const p of input.products) {
    if (p.aerosolGradeProduct) {
      zeProducts.add(p.name);
      zeProducts.add(p.aerosolGradeProduct);
    }
  }

  return {
    currentMonth: options.currentMonth,
    input,
    purchases,
    sales,
    rfc,
    productCalcs,
    movements,
    quality,
    zeProducts,
    ctx,
  };
}

export * from "./types";
export * from "./dates";
export { isRegenerated, productKey } from "./product-key";
export { stockAlerts } from "./alerts";
export { closeProposal, closeReview } from "./yearclose";
export type { CloseProposal, CloseProposalItem, ReviewIssues } from "./yearclose";
export type { StockAlert } from "./alerts";
export { dashboard, quotaTable } from "./kpis";
export type { DashboardResult, DashboardKpis, QuotaTable } from "./kpis";
export type { DashboardFilters } from "./filters";
export { purchaseForecast, salesForecast } from "./forecasts";
export type {
  ForecastView,
  MonthRow,
  PurchaseForecastResult,
  SalesForecastResult,
} from "./forecasts";
export {
  envFromData,
  validatePurchase,
  validateSale,
  validationData,
  validationEnv,
} from "./quality";
export type { FieldIssue, ValidationData, ValidationEnv } from "./quality";
export {
  defaultFreight,
  igfKg,
  IGF_MAX_EUR_KG,
  IGF_MIN_GWP,
  packageDeposits,
  packagesKg,
  quoteLine,
  quoteRecipe,
  quoteTotals,
  quotaFeeKg,
  saleEuPct,
} from "./quote";
export type {
  QuoteComponent,
  QuoteCost,
  QuoteLineInput,
  QuoteLineResult,
  QuoteParams,
  QuoteTotals,
} from "./quote";
