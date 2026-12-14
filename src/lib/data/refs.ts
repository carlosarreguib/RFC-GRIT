import type { GridMasters } from "./grid-types";
import type { RefSets } from "./row-validation";

const cache = new WeakMap<GridMasters, RefSets>();

/** Name sets used to validate typed/pasted references; built once per masters object. */
export function refsOf(masters: GridMasters): RefSets {
  let refs = cache.get(masters);
  if (!refs) {
    refs = {
      products: new Set(masters.products.map((p) => p.name)),
      companies: new Set(masters.companies.map((c) => c.name)),
      reps: new Set(masters.reps),
      statuses: new Set(masters.statuses.map((s) => s.name)),
      markets: new Set(masters.markets.map((m) => m.name)),
      incoterms: new Set(masters.incoterms),
    };
    cache.set(masters, refs);
  }
  return refs;
}
