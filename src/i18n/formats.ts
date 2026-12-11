import type { Formats } from "next-intl";

/**
 * Number/date presets. `useGrouping: "always"` forces the thousands separator
 * in Spanish also for 4-digit numbers (es: 1.234,5 · en: 1,234.5).
 */
export const formats = {
  number: {
    integer: { maximumFractionDigits: 0, useGrouping: "always" },
    decimal1: { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" },
    decimal2: { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" },
    decimal3: { minimumFractionDigits: 3, maximumFractionDigits: 3, useGrouping: "always" },
    percent: { style: "percent", maximumFractionDigits: 1 },
  },
  dateTime: {
    short: { day: "2-digit", month: "2-digit", year: "numeric" },
    month: { month: "short", year: "numeric" },
  },
} satisfies Formats;

export const BUSINESS_TIME_ZONE = "Europe/Madrid";
