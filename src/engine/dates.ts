/** Dates are ISO strings `YYYY-MM-DD`; month keys are `YYYY-MM-01`. Pure and timezone-free. */

export function monthKeyOf(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

export function monthOf(date: string): number {
  return Number(date.slice(5, 7));
}

export function addMonths(monthKey: string, n: number): string {
  const total = yearOf(monthKey) * 12 + (monthOf(monthKey) - 1) + n;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`;
}

/** The 12 month keys of the RFC year starting at `openingDate`. */
export function rfcMonths(openingDate: string): string[] {
  const start = monthKeyOf(openingDate);
  return Array.from({ length: 12 }, (_, i) => addMonths(start, i));
}

/**
 * `currentMonth` rule (DOMAIN_RULES §0): first day of the override's month if set,
 * otherwise first day of the month of `today` (already expressed in Europe/Madrid by the caller).
 */
export function resolveCurrentMonth(override: string | null, today: string): string {
  return monthKeyOf(override ?? today);
}

/** "Today" as `YYYY-MM-DD` in the business time zone. */
export function todayInBusinessZone(now: Date, timeZone = "Europe/Madrid"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts; // en-CA => YYYY-MM-DD
}
