import { buildPositions, type PositionModel } from "./positions";
import type { EngineInput, EngineOptions, MarketDef, Product, StatusDef } from "./types";

export interface Ctx {
  input: EngineInput;
  currentMonth: string;
  adjustmentsConsumeForecast: boolean;
  products: Map<string, Product>;
  statuses: Map<string, StatusDef>;
  markets: Map<string, MarketDef>;
  model: PositionModel;
  /** stock components of a product's recipe, with their share */
  stockRecipe: Map<string, Array<{ component: string; share: number }>>;
}

export function buildContext(input: EngineInput, options: EngineOptions): Ctx {
  const model = buildPositions(input.products);
  const products = new Map(input.products.map((p) => [p.name, p]));
  const stockRecipe = new Map<string, Array<{ component: string; share: number }>>();
  for (const p of input.products) {
    const list: Array<{ component: string; share: number }> = [];
    for (const [component, share] of Object.entries(p.recipe)) {
      if (model.stockComponents.has(component) && share) list.push({ component, share });
    }
    stockRecipe.set(p.name, list);
  }
  return {
    input,
    currentMonth: options.currentMonth,
    adjustmentsConsumeForecast: options.adjustmentsConsumeForecast ?? true,
    products,
    statuses: new Map(input.statuses.map((s) => [s.name, s])),
    markets: new Map(input.markets.map((m) => [m.name, m])),
    model,
    stockRecipe,
  };
}
