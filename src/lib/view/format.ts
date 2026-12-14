import { formatNumber, type GridLocale } from "@/components/grid/parsers";

/** Display helpers shared by the read-only screens (RFC, Dashboard, calendars). */
export interface Fmt {
  locale: GridLocale;
  /** number with fixed decimals, "" for null */
  n: (v: number | null | undefined, decimals?: number) => string;
  /** up to `max` decimals, none when the value is whole (kg tables) */
  nMax: (v: number | null | undefined, max?: number) => string;
  pct: (v: number | null | undefined) => string;
  /** "ene 27" / "Jan 27" from a month key (YYYY-MM-01) or a calendar month 1..12 of `year` */
  month: (key: string) => string;
  monthShort: (year: number, month: number) => string;
}

export function makeFmt(locale: GridLocale): Fmt {
  const label = (y: number, m: number, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...opts }).format(
      new Date(Date.UTC(y, m - 1, 1)),
    );
  return {
    locale,
    n: (v, d) =>
      v === null || v === undefined || !Number.isFinite(v) ? "" : formatNumber(v, locale, d),
    nMax: (v, max = 1) =>
      v === null || v === undefined || !Number.isFinite(v)
        ? ""
        : new Intl.NumberFormat(locale, {
            useGrouping: "always",
            maximumFractionDigits: max,
          }).format(v),
    pct: (v) =>
      v === null || v === undefined || !Number.isFinite(v)
        ? ""
        : `${formatNumber(v * 100, locale, 1)} %`,
    month: (key) =>
      label(Number(key.slice(0, 4)), Number(key.slice(5, 7)), { month: "short", year: "2-digit" }),
    monthShort: (year, month) => label(year, month, { month: "short" }),
  };
}

/** Negative numbers are shown in red (value + sign: never colour alone). */
export const isNegative = (v: number | null | undefined) =>
  typeof v === "number" && Math.round(v * 1000) / 1000 < 0;
