import { quotaTable, type QuotaTable } from "./kpis";
import type { Movement, Product, Settings } from "./types";

export type ForecastView = "Counted" | "Confirmed only" | "Forecast only";
export const CATEGORY_ORDER = ["HFC", "HFO", "HC", "Others"] as const;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function viewValue(m: Movement, view: ForecastView): number {
  if (view === "Counted") return m.countedKg;
  if (view === "Confirmed only") return m.basis === "Confirmed" ? m.countedKg : 0;
  return m.basis === "Forecast" ? m.countedKg : 0;
}

export interface MonthRow {
  label: string;
  /** index 0..11 = Jan..Dec */
  months: number[];
  total: number;
}

function monthRow(label: string, lines: Movement[], view: ForecastView): MonthRow {
  const months = Array.from({ length: 12 }, (_, i) =>
    sum(lines.filter((m) => m.month === i + 1).map((m) => viewValue(m, view))),
  );
  return { label, months, total: sum(months) };
}

function catRank(category: string): number {
  const i = (CATEGORY_ORDER as readonly string[]).indexOf(category);
  return i === -1 ? CATEGORY_ORDER.length : i;
}

function calendar(
  lines: Movement[],
  view: ForecastView,
  keyOf: (m: Movement) => string,
): Array<MonthRow & { category: string }> {
  const groups = new Map<string, Movement[]>();
  for (const m of lines) {
    const k = keyOf(m);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(m);
  }
  return [...groups.entries()]
    .map(([label, ls]) => ({ ...monthRow(label, ls, view), category: ls[0]!.category as string }))
    .filter((r) => r.months.some((v) => v > 0) || r.total > 0)
    .sort((a, b) => catRank(a.category) - catRank(b.category) || a.label.localeCompare(b.label));
}

// ---------- Purchase Forecast (§6) ----------

export interface PurchaseForecastFilters {
  year: number;
  origin?: "EU" | "CN";
  category?: string;
  product?: string;
  supplier?: string;
  view?: ForecastView;
}

export interface PurchaseForecastResult {
  byOrigin: { EU: MonthRow; CN: MonthRow; Total: MonthRow };
  cnQuota: QuotaTable;
  /** quota table with the View applied (planned = the view's tCO2eq) */
  cnQuotaView: Array<{
    month: number;
    tco2eq: number;
    cumulative: number;
    remaining: number | null;
    pctUsed: number | null;
  }>;
  calendar: Array<MonthRow & { category: string; tco2eq: number }>;
}

export function purchaseForecast(
  movements: Movement[],
  products: Map<string, Product>,
  zeProducts: Set<string>,
  settings: Settings,
  f: PurchaseForecastFilters,
): PurchaseForecastResult {
  const view = f.view ?? "Counted";
  const base = movements.filter(
    (m) =>
      m.source === "Purchases" &&
      m.type === "Purchase" &&
      m.year === f.year &&
      (f.category === undefined || m.category === f.category) &&
      (f.product === undefined || m.product === f.product) &&
      (f.supplier === undefined || m.company === f.supplier),
  );
  const noZe = (m: Movement) => !zeProducts.has(m.product);
  const totalLines = f.origin ? base.filter((m) => m.origin === f.origin) : base;

  const byOrigin = {
    EU: monthRow(
      "EU",
      base.filter((m) => m.origin === "EU" && noZe(m)),
      view,
    ),
    CN: monthRow(
      "CN",
      base.filter((m) => m.origin === "CN" && noZe(m)),
      view,
    ),
    Total: monthRow("Total", totalLines, view),
  };

  // CN quota with the View applied (product filters do not apply)
  const cnAll = movements.filter(
    (m) =>
      m.source === "Purchases" && m.type === "Purchase" && m.year === f.year && m.origin === "CN",
  );
  const annual = settings.quotas[f.year] ?? null;
  let cum = 0;
  const cnQuotaView = Array.from({ length: 12 }, (_, i) => {
    const tco2eq = sum(
      cnAll
        .filter((m) => m.month === i + 1)
        .filter(
          (m) =>
            view === "Counted" ||
            (view === "Confirmed only" ? m.basis === "Confirmed" : m.basis === "Forecast"),
        )
        .map((m) => m.quotaTco2eq),
    );
    cum += tco2eq;
    return {
      month: i + 1,
      tco2eq,
      cumulative: cum,
      remaining: annual === null ? null : annual - cum,
      pctUsed: annual === null || annual === 0 ? null : cum / annual,
    };
  });

  const cal = calendar(totalLines, view, (m) => m.product).map((r) => ({
    ...r,
    tco2eq: (r.total * (products.get(r.label)?.gwp ?? 0)) / 1000,
  }));

  return {
    byOrigin,
    cnQuota: quotaTable(movements, f.year, settings),
    cnQuotaView,
    calendar: cal,
  };
}

// ---------- Sales Forecast (§7) ----------

export interface SalesForecastFilters {
  year: number;
  channel?: string;
  market?: string;
  category?: string;
  product?: string;
  customer?: string;
  rep?: string;
  reclaimed?: boolean;
  view?: ForecastView;
}

export interface SalesForecastResult {
  byChannel: {
    Distribution: MonthRow;
    Integration: MonthRow;
    Total: MonthRow;
    Reclaimed: MonthRow;
  };
  calendar: Array<MonthRow & { category: string }>;
}

export function salesForecast(movements: Movement[], f: SalesForecastFilters): SalesForecastResult {
  const view = f.view ?? "Counted";
  const lines = movements.filter(
    (m) =>
      m.source === "Sales" &&
      m.type === "Sale" &&
      m.year === f.year &&
      (f.channel === undefined || m.channel === f.channel) &&
      (f.market === undefined || m.market === f.market) &&
      (f.category === undefined || m.category === f.category) &&
      (f.product === undefined || m.product === f.product) &&
      (f.customer === undefined || m.company === f.customer) &&
      (f.rep === undefined || m.rep === f.rep) &&
      (f.reclaimed === undefined || m.reclaimed === f.reclaimed),
  );
  return {
    byChannel: {
      Distribution: monthRow(
        "Distribution",
        lines.filter((m) => m.channel === "Distribution"),
        view,
      ),
      Integration: monthRow(
        "Integration",
        lines.filter((m) => m.channel === "Integration"),
        view,
      ),
      Total: monthRow("Total", lines, view),
      Reclaimed: monthRow(
        "Reclaimed",
        lines.filter((m) => m.reclaimed),
        view,
      ),
    },
    calendar: calendar(lines, view, (m) => m.productKey),
  };
}
