import type { RfcResult } from "./types";

export interface StockAlert {
  position: string;
  /** first month with round(closing, 3) < 0 (`YYYY-MM-01`) */
  firstBreakMonth: string;
  minStock: number;
  minMonth: string;
  /**
   * The position's Opening stock is not loaded yet (no Opening line, or all of them with 0 kg).
   * The stock is projected from 0, so the break may just mean "inventory pending".
   */
  pendingInventory: boolean;
}

/**
 * Stock-break alerts shown in the app (no e-mail, no stored state): one entry per *position*
 * (never the Totals) whose projected closing stock goes below zero in the RFC year.
 * Ordered by first break month, then by RFC order. The caller decides how to present the
 * `pendingInventory` ones (the app lists them apart, as a softer notice).
 */
export function stockAlerts(rfc: RfcResult): StockAlert[] {
  const out: StockAlert[] = [];
  for (const row of rfc.rows) {
    if (row.def.isTotal) continue;
    const { firstBreakMonth, minStock, minMonth } = row.summary;
    if (firstBreakMonth === null || minStock === null || minMonth === null) continue;
    out.push({
      position: row.def.key,
      firstBreakMonth,
      minStock,
      minMonth,
      pendingInventory: row.openingPendingInventory,
    });
  }
  return out
    .map((a, i) => [a, i] as const)
    .sort((x, y) =>
      x[0].firstBreakMonth < y[0].firstBreakMonth
        ? -1
        : x[0].firstBreakMonth > y[0].firstBreakMonth
          ? 1
          : x[1] - y[1],
    )
    .map(([a]) => a);
}
