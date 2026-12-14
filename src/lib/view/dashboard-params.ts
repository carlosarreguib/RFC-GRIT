import type { DashboardFilters, EngineResult } from "@/engine";

type Params = Record<string, string | string[] | undefined>;

const first = (p: Params, k: string): string | undefined => {
  const v = p[k];
  const s = Array.isArray(v) ? v[0] : v;
  return s === undefined || s === "" || s === "All" ? undefined : s;
};
const num = (p: Params, k: string): number | undefined => {
  const s = first(p, k);
  if (s === undefined) return undefined;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
};

/** URL query → dashboard filters (the URL is the single source of truth, so views are shareable). */
export function parseDashboardFilters(p: Params): DashboardFilters {
  const reclaimed = first(p, "reclaimed");
  return {
    type: first(p, "type") as DashboardFilters["type"],
    product: first(p, "product"),
    category: first(p, "category"),
    year: num(p, "year"),
    month: num(p, "month"),
    status: first(p, "status"),
    company: first(p, "company"),
    rep: first(p, "rep"),
    market: first(p, "market"),
    channel: first(p, "channel"),
    origin: first(p, "origin"),
    reclaimed: reclaimed === undefined ? undefined : reclaimed === "Yes",
    incoterm: first(p, "incoterm"),
    minKg: num(p, "minKg"),
    maxKg: num(p, "maxKg"),
    minPrice: num(p, "minPrice"),
    maxPrice: num(p, "maxPrice"),
    stockProduct: first(p, "stock"),
  };
}

export interface Option {
  value: string;
  label: string;
}
const opts = (xs: Iterable<string>): Option[] =>
  [...new Set(xs)]
    .filter((x) => x !== "" && x != null)
    .sort((a, b) => a.localeCompare(b))
    .map((v) => ({ value: v, label: v }));

/** Values offered by each dashboard filter. */
export function dashboardOptions(r: EngineResult) {
  const m = r.movements;
  const stockProducts = [
    ...new Set(r.rfc.positions.flatMap((p) => (p.kind === "aerosol" ? [p.key] : [p.product]))),
  ];
  return {
    type: ["Purchase", "Sale", "Opening", "Adjustment in", "Adjustment out"].map((v) => ({
      value: v,
      label: v,
    })),
    product: opts(r.input.products.map((p) => p.name)),
    category: ["HFC", "HFO", "HC", "Others"].map((v) => ({ value: v, label: v })),
    year: [...new Set(m.map((x) => x.year))]
      .sort()
      .map((y) => ({ value: String(y), label: String(y) })),
    status: [
      { value: "Counted", label: "Counted" },
      { value: "Confirmed", label: "Confirmed" },
      { value: "Forecast", label: "Forecast" },
      ...r.input.statuses.map((s) => ({ value: s.name, label: s.name })),
    ].filter((o, i, a) => a.findIndex((x) => x.value === o.value) === i),
    company: opts(m.map((x) => x.company ?? "")),
    rep: opts(m.map((x) => x.rep ?? "")),
    market: opts(r.input.markets.map((x) => x.name)),
    channel: ["Integration", "Distribution"].map((v) => ({ value: v, label: v })),
    origin: ["EU", "CN", "Mixed", "n/a"].map((v) => ({ value: v, label: v })),
    incoterm: opts(m.map((x) => x.incoterm ?? "")),
    stock: opts(stockProducts),
  };
}
