import type { ForecastView } from "@/engine";

type Params = Record<string, string | string[] | undefined>;

export const FORECAST_VIEWS: ForecastView[] = ["Counted", "Confirmed only", "Forecast only"];

const one = (v: string | string[] | undefined) => {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s !== "All" ? s : undefined;
};

/** Query → filters of the Purchase Forecast (year defaults to the year of the current month). */
export function parsePurchaseForecast(sp: Params, currentMonth: string) {
  const view = one(sp.view) as ForecastView | undefined;
  return {
    year: Number(one(sp.year)) || Number(currentMonth.slice(0, 4)),
    origin: one(sp.origin) as "EU" | "CN" | undefined,
    category: one(sp.category),
    product: one(sp.product),
    supplier: one(sp.supplier),
    view: view && FORECAST_VIEWS.includes(view) ? view : ("Counted" as ForecastView),
  };
}

/** Query → filters of the Sales Forecast. */
export function parseSalesForecast(sp: Params, currentMonth: string) {
  const view = one(sp.view) as ForecastView | undefined;
  const reclaimed = one(sp.reclaimed);
  return {
    year: Number(one(sp.year)) || Number(currentMonth.slice(0, 4)),
    channel: one(sp.channel),
    market: one(sp.market),
    category: one(sp.category),
    product: one(sp.product),
    customer: one(sp.customer),
    rep: one(sp.rep),
    reclaimed: reclaimed === undefined ? undefined : reclaimed === "Yes",
    view: view && FORECAST_VIEWS.includes(view) ? view : ("Counted" as ForecastView),
  };
}
