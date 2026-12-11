import type { Ctx } from "./context";
import { NON_STOCK_BASE_COMPONENTS } from "./positions";
import type { ProductCalc, PurchaseLine, RfcResult, SaleLine } from "./types";
import { num } from "./lines";

const NON_STOCK_THRESHOLD = 0.05;

/** R10 – reference cost per product (std cost, else latest counted purchase price) */
export function computeCostRefs(ctx: Ctx, purchases: PurchaseLine[]): Map<string, number | null> {
  const latest = new Map<string, { date: string; idx: number; price: number }>();
  purchases.forEach((l, idx) => {
    if (l.type !== "Purchase" || !l.deliveryDate) return;
    if (!(l.countedKg > 0) || !(num(l.price) > 0)) return;
    const prev = latest.get(l.product);
    if (!prev || l.deliveryDate > prev.date || (l.deliveryDate === prev.date && idx > prev.idx)) {
      latest.set(l.product, { date: l.deliveryDate, idx, price: l.price as number });
    }
  });
  const out = new Map<string, number | null>();
  for (const p of ctx.input.products) {
    out.set(p.name, p.stdCost ?? latest.get(p.name)?.price ?? null);
  }
  return out;
}

/** R11 – non-stock cost per product; also derives Self % and the recipe total */
export function computeProductCalcs(
  ctx: Ctx,
  costRefs: Map<string, number | null>,
): Map<string, ProductCalc> {
  const out = new Map<string, ProductCalc>();
  for (const p of ctx.input.products) {
    const sharesSum = Object.values(p.recipe).reduce((a, b) => a + b, 0);
    const selfPct = Math.max(0, 1 - sharesSum);

    let missing = false;
    let total = 0;
    const consider = (share: number, cost: number | null | undefined) => {
      if (!share) return;
      if (cost === null || cost === undefined) {
        if (share >= NON_STOCK_THRESHOLD) missing = true;
        return;
      }
      total += share * cost;
    };
    for (const c of NON_STOCK_BASE_COMPONENTS) consider(p.recipe[c] ?? 0, costRefs.get(c));
    consider(selfPct, costRefs.get(p.name));

    out.set(p.name, {
      name: p.name,
      costRef: costRefs.get(p.name) ?? null,
      nonStockCost: missing ? null : total,
      selfPct,
      recipeTotal: sharesSum + selfPct,
    });
  }
  return out;
}

/** R12 – cost / margin of each sale line (needs the RFC WAC) */
export function applySaleCosts(
  ctx: Ctx,
  sales: SaleLine[],
  rfc: RfcResult,
  calcs: Map<string, ProductCalc>,
): SaleLine[] {
  const opening = ctx.input.settings.openingDate;
  const monthIdx = new Map(rfc.months.map((m, i) => [m, i]));
  const wacByPos = new Map(rfc.rows.map((r) => [r.def.key, r.months.map((m) => m.wac)]));

  return sales.map((l) => {
    const eligible = l.type === "Sale" && l.countedKg > 0 && l.date !== null && l.date >= opening;
    if (!eligible) return l;
    const i = l.monthKey ? monthIdx.get(l.monthKey) : undefined;
    if (i === undefined || !l.zeValid) return l;

    const nonStock = calcs.get(l.product)?.nonStockCost ?? null;
    if (nonStock === null) return l;

    let cost = l.countedKg * nonStock;
    for (const [pos, kg] of Object.entries(l.positions)) {
      if (kg === null) return l;
      if (kg <= 0) continue;
      const wac = wacByPos.get(pos)?.[i] ?? null;
      if (wac === null) return l;
      cost += kg * wac;
    }
    const margin = l.countedAmount - cost;
    const hasMargin = num(l.price) !== 0;
    return {
      ...l,
      cost,
      margin: hasMargin ? margin : null,
      marginPct: hasMargin && l.countedAmount !== 0 ? margin / l.countedAmount : null,
    };
  });
}
