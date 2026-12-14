import type { DashboardFilters } from "@/engine";
import type { Tr } from "./context";

export type FilterList = Array<[label: string, value: string]>;

/** Human-readable list of the filters in force (shown in the Excel summary and the PDF header). */
export function dashboardFilterList(f: DashboardFilters, t: Tr): FilterList {
  const out: FilterList = [];
  const add = (key: string, value: unknown) => {
    if (value === undefined || value === null || value === "") return;
    out.push([t(`dashboard.f.${key}`), String(value)]);
  };
  add("type", f.type);
  add("product", f.product);
  add("category", f.category);
  add("year", f.year);
  add("month", f.month);
  add("status", f.status);
  add("company", f.company);
  add("rep", f.rep);
  add("market", f.market);
  add("channel", f.channel);
  add("origin", f.origin);
  if (f.reclaimed !== undefined)
    add("reclaimed", f.reclaimed ? t("dashboard.yes") : t("dashboard.no"));
  add("incoterm", f.incoterm);
  add("minKg", f.minKg);
  add("maxKg", f.maxKg);
  add("minPrice", f.minPrice);
  add("maxPrice", f.maxPrice);
  add("stock", f.stockProduct);
  return out;
}

export function forecastFilterList(f: Record<string, unknown>, t: Tr): FilterList {
  const out: FilterList = [];
  for (const [key, value] of Object.entries(f)) {
    if (value === undefined || value === null || value === "") continue;
    const text =
      key === "view"
        ? t(`forecast.views.${String(value)}`)
        : key === "reclaimed"
          ? value
            ? t("forecast.yes")
            : t("forecast.no")
          : String(value);
    out.push([t(`forecast.f.${key}`), text]);
  }
  return out;
}
