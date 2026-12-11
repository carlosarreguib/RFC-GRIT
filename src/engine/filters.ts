import type { Movement } from "./types";

/** Dashboard filters (DOMAIN_RULES §5.2). `undefined` = "All". */
export interface DashboardFilters {
  type?: Movement["type"];
  product?: string;
  category?: string;
  year?: number;
  month?: number;
  /** "Counted" | "Confirmed" | "Forecast" | a concrete status name */
  status?: string;
  company?: string;
  rep?: string;
  market?: string;
  channel?: string;
  origin?: string;
  reclaimed?: boolean;
  incoterm?: string;
  minKg?: number;
  maxKg?: number;
  minPrice?: number;
  maxPrice?: number;
  /** only used by the stock projection */
  stockProduct?: string;
}

function statusMatches(m: Movement, status: string | undefined): boolean {
  if (status === undefined) return true;
  if (status === "Counted") return m.countedKg !== 0;
  if (status === "Confirmed") return m.basis === "Confirmed";
  if (status === "Forecast") return m.basis === "Forecast";
  return m.status === status;
}

function matches(m: Movement, f: DashboardFilters, includeDate: boolean): boolean {
  if (f.type !== undefined && m.type !== f.type) return false;
  if (f.product !== undefined && m.product !== f.product) return false;
  if (f.category !== undefined && m.category !== f.category) return false;
  if (includeDate) {
    if (f.year !== undefined && m.year !== f.year) return false;
    if (f.month !== undefined && m.month !== f.month) return false;
  }
  if (!statusMatches(m, f.status)) return false;
  if (f.company !== undefined && m.company !== f.company) return false;
  if (f.rep !== undefined && m.rep !== f.rep) return false;
  if (f.market !== undefined && m.market !== f.market) return false;
  if (f.channel !== undefined && m.channel !== f.channel) return false;
  if (f.origin !== undefined && (m.origin ?? "") !== f.origin) return false;
  if (f.reclaimed !== undefined && m.reclaimed !== f.reclaimed) return false;
  if (f.incoterm !== undefined && m.incoterm !== f.incoterm) return false;
  if (f.minKg !== undefined && m.qtyKg < f.minKg) return false;
  if (f.maxKg !== undefined && m.qtyKg > f.maxKg) return false;
  const price = m.price ?? 0;
  if (f.minPrice !== undefined && price < f.minPrice) return false;
  if (f.maxPrice !== undefined && price > f.maxPrice) return false;
  return true;
}

/** `mask_all`: every filter */
export function applyFilters(movements: Movement[], f: DashboardFilters): Movement[] {
  return movements.filter((m) => matches(m, f, true));
}

/** `mask_no_date`: every filter except Year and Month */
export function applyFiltersNoDate(movements: Movement[], f: DashboardFilters): Movement[] {
  return movements.filter((m) => matches(m, f, false));
}
