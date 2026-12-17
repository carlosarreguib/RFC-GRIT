import { readFileSync } from "node:fs";
import { formatNumber } from "../../src/components/grid/parsers";
import { makeFmt } from "../../src/lib/view/format";

/**
 * Figures the real-data e2e specs expect on screen. They come from the database itself
 * (tests/fixtures-db/snapshot.json, regenerate right before running with `npm run fixtures:extract:db`),
 * so they follow the data instead of the old Excel's hard-coded values.
 */
interface Ui {
  dashboard: {
    kpis: Record<string, number | null>;
    topCustomers: Array<{ customer: string; kEur: number }>;
    quotaActual: number;
    quotaPlanned: number;
    quotaDecember: number;
    salesTableKEur: number;
  };
  alerts: Array<{
    position: string;
    firstBreakMonth: string;
    minStock: number;
    pendingInventory: boolean;
  }>;
  rfc: {
    r134aEuClosingJan: number | null;
    ze: { closing: number; wac: number; stockValue: number };
    zeA: { closing: number; wac: number; stockValue: number };
    zeTotalClosingJan: number;
  };
  purchaseForecast: {
    EU: number;
    CN: number;
    total: number;
    quotaByYear: Record<string, number>;
    quotaDecember2026: number;
  };
  salesForecast: Record<
    "Distribution" | "Integration" | "Total" | "Reclaimed" | "IntegrationJan",
    number
  >;
  rows: { purchases: number; sales: number; companies: number };
}

export const ui: Ui = (
  JSON.parse(readFileSync("tests/fixtures-db/snapshot.json", "utf8")) as { ui: Ui }
).ui;

const f = makeFmt("es");
/** fixed decimals, Spanish format with thousands separators (as the screens show them) */
export const n = (v: number | null | undefined, d = 1) => formatNumber(v, "es", d);
/** up to 1 decimal, none when whole (kg tables) */
export const nMax = (v: number) => f.nMax(v, 1);
export const monthLabel = (key: string) => f.month(key);
export const pct = (v: number | null | undefined) => f.pct(v);
