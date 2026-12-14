import type { GridLocale } from "@/components/grid/parsers";
import { makeFmt, type Fmt } from "@/lib/view/format";

/** Translator for any message key ("dashboard.kpi.salesT"); built from next-intl in the route handlers. */
export type Tr = (key: string, values?: Record<string, string | number>) => string;

export interface ExportCtx {
  locale: GridLocale;
  t: Tr;
  f: Fmt;
  /** who is exporting (shown in the report header) */
  user: string;
  /** moment of generation, already formatted in the business time zone */
  generated: string;
  /** `YYYYMMDD-HHmm` for file names */
  stamp: string;
}

const TZ = "Europe/Madrid";

export function makeExportCtx(
  locale: GridLocale,
  t: Tr,
  user: string,
  now = new Date(),
): ExportCtx {
  const generated = new Intl.DateTimeFormat(locale, {
    timeZone: TZ,
    dateStyle: "short",
    timeStyle: "short",
  }).format(now);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return {
    locale,
    t,
    f: makeFmt(locale),
    user,
    generated,
    stamp: `${p.year}${p.month}${p.day}-${p.hour}${p.minute}`,
  };
}
