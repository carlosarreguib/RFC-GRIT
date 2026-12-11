import { applyFilters, applyFiltersNoDate, type DashboardFilters } from "./filters";
import type { Movement, PositionDef, RfcResult, RfcRow, Settings } from "./types";

const sumBy = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
const div = (a: number, b: number): number | null => (b === 0 ? null : a / b);

export interface QuotaMonth {
  month: number;
  actual: number;
  planned: number;
  cumulative: number;
}

export interface QuotaTable {
  year: number;
  annualQuota: number | null;
  months: Array<QuotaMonth & { remaining: number | null; pctUsed: number | null }>;
  totalPlanned: number;
  remaining: number | null;
  pctUsed: number | null;
}

/**
 * DOMAIN_RULES §5.5 – F-Gas quota table of a year (no line filters).
 * `purchases` must be the purchase movements (any type); only quota_tco2eq counts.
 */
export function quotaTable(movements: Movement[], year: number, settings: Settings): QuotaTable {
  const annual = settings.quotas[year] ?? null;
  const rows = movements.filter((m) => m.source === "Purchases" && m.year === year);
  let cum = 0;
  const months = Array.from({ length: 12 }, (_, i) => {
    const inMonth = rows.filter((m) => m.month === i + 1);
    const actual = sumBy(
      inMonth.filter((m) => m.basis === "Confirmed"),
      (m) => m.quotaTco2eq,
    );
    const planned = sumBy(inMonth, (m) => m.quotaTco2eq);
    cum += planned;
    return {
      month: i + 1,
      actual,
      planned,
      cumulative: cum,
      remaining: annual === null ? null : annual - cum,
      pctUsed: annual === null || annual === 0 ? null : cum / annual,
    };
  });
  return {
    year,
    annualQuota: annual,
    months,
    totalPlanned: cum,
    remaining: annual === null ? null : annual - cum,
    pctUsed: annual === null || annual === 0 ? null : cum / annual,
  };
}

export interface DashboardKpis {
  countedSalesT: number;
  countedSalesKEur: number;
  countedPurchasesT: number;
  countedPurchasesKEur: number;
  marginKEur: number;
  marginPct: number | null;
  avgSalesPrice: number | null;
  avgPurchasePrice: number | null;
  lines: number;
  grossOfferedKEur: number;
  weightedPipelineKEur: number;
  conversion: number | null;
  reclaimedSalesT: number;
  positionsWithBreak: number;
  remainingQuota: number | null;
  salesWithMargin: number;
}

export interface StockSeriesPoint {
  monthKey: string;
  value: number | null;
}

export interface DashboardResult {
  chartYear: number;
  filtered: Movement[];
  kpis: DashboardKpis;
  salesVsPurchases: Array<{ month: number; salesT: number; purchasesT: number }>;
  topCustomers: Array<{ customer: string; kEur: number }>;
  quota: QuotaTable;
  marginByMonth: Array<{ month: number; kEur: number }>;
  stockProjection: Array<{ name: string; points: StockSeriesPoint[] }>;
  alarms: {
    grid: Array<{ position: string; closing: Array<number | null> }>;
    breaks: Array<{
      position: string;
      firstBreakMonth: string;
      minStock: number;
      minMonth: string;
    }>;
  };
  salesTable: Array<{ month: number; countedT: number; countedKEur: number; marginKEur: number }>;
}

export interface DashboardContext {
  movements: Movement[];
  rfc: RfcResult;
  settings: Settings;
  currentMonth: string;
}

function stockProjection(
  rfc: RfcResult,
  stockProduct: string | undefined,
): DashboardResult["stockProjection"] {
  const posRows = rfc.rows.filter((r) => !r.def.isTotal) as Array<
    RfcRow & { def: PositionDef & { isTotal: false } }
  >;
  const series = (name: string, f: (i: number) => number | null) => ({
    name,
    points: rfc.months.map((monthKey, i) => ({ monthKey, value: f(i) })),
  });

  if (stockProduct === undefined) {
    const zeRows = posRows.filter((r) => r.def.kind === "refrigerant" || r.def.kind === "aerosol");
    const cn = posRows.filter((r) => r.def.kind === "CN");
    const cnSum = (i: number) => cn.reduce((a, r) => a + (r.months[i]!.closing ?? 0), 0);
    return [
      series("EU + simple", (i) => {
        if (zeRows.some((r) => r.months[i]!.closing === null)) return null;
        const all = posRows.reduce((a, r) => a + (r.months[i]!.closing ?? 0), 0);
        return all - cnSum(i);
      }),
      series("CN", cnSum),
    ];
  }

  const own = posRows.filter((r) => r.def.key === stockProduct || r.def.product === stockProduct);
  // a product with split → its EU and CN positions; otherwise its own position
  const exact = posRows.filter((r) => r.def.key === stockProduct);
  const selected = exact.length > 0 ? exact : own;
  return selected.map((r) => series(r.def.key, (i) => r.months[i]!.closing));
}

export function dashboard(ctx: DashboardContext, filters: DashboardFilters): DashboardResult {
  const { movements, rfc, settings } = ctx;
  const currentYear = Number(ctx.currentMonth.slice(0, 4));
  const chartYear = filters.year ?? currentYear;

  const all = applyFilters(movements, filters);
  const noDate = applyFiltersNoDate(movements, filters);

  const sales = all.filter((m) => m.type === "Sale");
  const purchases = all.filter((m) => m.type === "Purchase");
  const withMargin = sales.filter((m) => m.margin !== null);
  const marginSum = sumBy(withMargin, (m) => m.margin ?? 0);

  const wonLost = sales.filter((m) =>
    ["Purchase Order", "Delivered", "Lost"].includes(m.status ?? ""),
  );
  const won = wonLost.filter((m) => m.status !== "Lost");

  const quota = quotaTable(movements, chartYear, settings);
  const positionsWithBreak = rfc.rows.filter(
    (r) => !r.def.isTotal && r.summary.firstBreakMonth !== null,
  ).length;

  const kpis: DashboardKpis = {
    countedSalesT: sumBy(sales, (m) => m.countedKg) / 1000,
    countedSalesKEur: sumBy(sales, (m) => m.countedAmount) / 1000,
    countedPurchasesT: sumBy(purchases, (m) => m.countedKg) / 1000,
    countedPurchasesKEur: sumBy(purchases, (m) => m.countedAmount) / 1000,
    marginKEur: marginSum / 1000,
    marginPct: div(
      marginSum,
      sumBy(withMargin, (m) => m.countedAmount),
    ),
    avgSalesPrice: div(
      sumBy(sales, (m) => m.countedAmount),
      sumBy(sales, (m) => m.countedKg),
    ),
    avgPurchasePrice: div(
      sumBy(purchases, (m) => m.countedAmount),
      sumBy(purchases, (m) => m.countedKg),
    ),
    lines: all.length,
    grossOfferedKEur: sumBy(sales, (m) => m.amount) / 1000,
    weightedPipelineKEur:
      sumBy(
        sales.filter((m) => m.basis === "Pipeline"),
        (m) => m.weightedAmount,
      ) / 1000,
    conversion: div(won.length, wonLost.length),
    reclaimedSalesT:
      sumBy(
        sales.filter((m) => m.reclaimed),
        (m) => m.countedKg,
      ) / 1000,
    positionsWithBreak,
    remainingQuota: quota.remaining,
    salesWithMargin: withMargin.length,
  };

  const inChartYear = (list: Movement[]) => list.filter((m) => m.year === chartYear);
  const byMonth = <T>(list: Movement[], f: (xs: Movement[]) => T) =>
    Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      v: f(list.filter((m) => m.month === i + 1)),
    }));

  const ndYear = inChartYear(noDate);
  const salesVsPurchases = byMonth(ndYear, (xs) => ({
    salesT:
      sumBy(
        xs.filter((m) => m.type === "Sale"),
        (m) => m.countedKg,
      ) / 1000,
    purchasesT:
      sumBy(
        xs.filter((m) => m.type === "Purchase"),
        (m) => m.countedKg,
      ) / 1000,
  })).map(({ month, v }) => ({ month, ...v }));

  const byCustomer = new Map<string, number>();
  for (const m of sales) {
    const k = m.company && m.company !== "" ? m.company : "(sin cliente)";
    byCustomer.set(k, (byCustomer.get(k) ?? 0) + m.countedAmount / 1000);
  }
  const topCustomers = [...byCustomer.entries()]
    .map(([customer, kEur]) => ({ customer, kEur }))
    .sort((a, b) => b.kEur - a.kEur || a.customer.localeCompare(b.customer))
    .slice(0, 10);

  const marginByMonth = byMonth(
    ndYear.filter((m) => m.type === "Sale"),
    (xs) => sumBy(xs, (m) => m.margin ?? 0) / 1000,
  ).map(({ month, v }) => ({ month, kEur: v }));

  const posRows = rfc.rows.filter((r) => !r.def.isTotal);
  const alarms: DashboardResult["alarms"] = {
    grid: posRows.map((r) => ({ position: r.def.key, closing: r.months.map((m) => m.closing) })),
    breaks: posRows
      .filter((r) => r.summary.firstBreakMonth !== null)
      .map((r) => ({
        position: r.def.key,
        firstBreakMonth: r.summary.firstBreakMonth!,
        minStock: r.summary.minStock!,
        minMonth: r.summary.minMonth!,
      })),
  };

  const allYear = inChartYear(movements).filter((m) => m.type === "Sale");
  const salesTable = byMonth(allYear, (xs) => ({
    countedT: sumBy(xs, (m) => m.countedKg) / 1000,
    countedKEur: sumBy(xs, (m) => m.countedAmount) / 1000,
    marginKEur: sumBy(xs, (m) => m.margin ?? 0) / 1000,
  })).map(({ month, v }) => ({ month, ...v }));

  return {
    chartYear,
    filtered: all,
    kpis,
    salesVsPurchases,
    topCustomers,
    quota,
    marginByMonth,
    stockProjection: stockProjection(rfc, filters.stockProduct),
    alarms,
    salesTable,
  };
}
