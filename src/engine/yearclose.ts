import { addMonths, yearOf } from "./dates";
import type { EngineResult } from "./index";
import type { Origin } from "./types";

/** One Opening line the year close proposes to create (one per stock position). */
export interface CloseProposalItem {
  /** RFC position key (e.g. "R-134a EU") */
  position: string;
  /** product of the Opening line (the aerosol grade product for the aerosol position) */
  product: string;
  /** origin of the Opening line (non-split positions use EU, like the imported Openings) */
  origin: Origin;
  /** closing stock of the last month of the RFC year, in kg (negative stock is proposed as 0) */
  kg: number;
  /** WAC of the last month with a cost, €/kg; null = unknown */
  cost: number | null;
  /** the projected closing stock was below zero (proposed as 0 kg) */
  negative: boolean;
  /** the closing stock cannot be computed (opening stock or aerosol % pending) */
  pending: boolean;
}

export interface CloseProposal {
  /** RFC year being closed */
  year: number;
  /** current `settings.opening_date` and the one the close would set */
  openingDate: string;
  newOpeningDate: string;
  newYear: number;
  /** last month of the year being closed (`YYYY-MM-01`) */
  lastMonth: string;
  items: CloseProposalItem[];
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Step 2 of the guided year close: closing stock and WAC of the last RFC month, per position. */
export function closeProposal(r: EngineResult): CloseProposal {
  const openingDate = r.input.settings.openingDate;
  const newOpeningDate = `${yearOf(addMonths(openingDate, 12))}${openingDate.slice(4)}`;
  const last = r.rfc.months.length - 1;
  const items: CloseProposalItem[] = [];

  for (const row of r.rfc.rows) {
    if (row.def.isTotal) continue;
    const def = row.def;
    const closing = row.months[last]?.closing ?? null;
    let cost: number | null = null;
    for (let i = last; i >= 0; i--) {
      const w = row.months[i]?.wac ?? null;
      if (w !== null) {
        cost = w;
        break;
      }
    }
    const negative = closing !== null && round3(closing) < 0;
    const kg = closing === null || negative ? 0 : round3(closing * 1000);
    items.push({
      position: def.key,
      product: def.kind === "aerosol" ? def.key : def.product,
      origin: def.kind === "CN" ? "CN" : "EU",
      kg,
      cost: kg > 0 || cost !== null ? cost : null,
      negative,
      pending: closing === null,
    });
  }

  return {
    year: yearOf(openingDate),
    openingDate,
    newOpeningDate,
    newYear: yearOf(newOpeningDate),
    lastMonth: r.rfc.months[last]!,
    items,
  };
}

export interface ReviewIssues {
  /** purchases/sales dated before the current month that are still Pipeline or Forecast */
  stalePurchases: number;
  staleSales: number;
  /** positions whose opening stock of the current year was never loaded */
  pendingOpenings: string[];
  /** the F-Gas quota of the new year is not set */
  quotaMissing: boolean;
  /** Opening lines already exist at the new opening date (the close would duplicate them) */
  openingsAlreadyExist: number;
}

/** Step 1 of the guided year close: what should be reviewed before closing. */
export function closeReview(r: EngineResult, newOpeningDate: string): ReviewIssues {
  const stale = (l: { monthKey: string | null; basis: string; type: string }) =>
    l.monthKey !== null &&
    l.monthKey < r.currentMonth &&
    (l.basis === "Pipeline" || l.basis === "Forecast");
  const newYear = yearOf(newOpeningDate);
  return {
    stalePurchases: r.purchases.filter(stale).length,
    staleSales: r.sales.filter(stale).length,
    pendingOpenings: r.rfc.rows
      .filter((x) => !x.def.isTotal && x.openingPendingInventory)
      .map((x) => x.def.key),
    quotaMissing: !((r.input.settings.quotas[newYear] ?? null) !== null),
    openingsAlreadyExist: r.purchases.filter(
      (l) => l.type === "Opening" && l.deliveryDate === newOpeningDate,
    ).length,
  };
}
