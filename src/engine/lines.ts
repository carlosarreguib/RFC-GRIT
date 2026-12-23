import type { Ctx } from "./context";
import { monthKeyOf, monthOf, yearOf } from "./dates";
import { productKey } from "./product-key";
import type {
  Basis,
  Channel,
  PositionKg,
  Product,
  PurchaseInput,
  PurchaseLine,
  SaleInput,
  SaleLine,
  SalesOrigin,
} from "./types";

/** Excel's N(): non-numbers count as 0 */
export function num(x: number | null | undefined): number {
  return typeof x === "number" && Number.isFinite(x) ? x : 0;
}

// ---------- R1, R2 ----------

/** R1 – effective probability */
export function effectiveProbability(prob: number | null, status: string | null, ctx: Ctx): number {
  if (prob !== null && prob !== undefined) return prob;
  if (status) return ctx.statuses.get(status)?.probability ?? 0;
  return 0;
}

/** R2 – basis */
export function basisOf(
  type: string,
  status: string | null,
  effProb: number,
  ctx: Ctx,
): Basis | "" {
  if (type === "Opening") return "Opening";
  if (type === "Adjustment") return "Adjustment";
  const statusBasis = status ? ctx.statuses.get(status)?.basis : undefined;
  const threshold = ctx.input.settings.pipelineThreshold;
  if (statusBasis === "Pipeline" && threshold !== null && effProb >= threshold) return "Confirmed";
  return statusBasis ?? "";
}

// ---------- R5 helper ----------

interface Consumption {
  forecast: Map<string, number>;
  consumed: Map<string, number>;
}

function consumeForecast(
  rows: Array<{
    key: string;
    basis: Basis | "";
    type: string;
    qty: number;
    countsAsConfirmed: string;
  }>,
  adjustmentsConsume: boolean,
): Consumption {
  const forecast = new Map<string, number>();
  const consumed = new Map<string, number>();
  for (const r of rows) {
    if (r.basis === "Forecast") forecast.set(r.key, (forecast.get(r.key) ?? 0) + r.qty);
    else if (r.basis === "Confirmed" && r.type === r.countsAsConfirmed)
      consumed.set(r.key, (consumed.get(r.key) ?? 0) + r.qty);
    else if (adjustmentsConsume && r.type === "Adjustment")
      consumed.set(r.key, (consumed.get(r.key) ?? 0) + Math.max(0, r.qty));
  }
  return { forecast, consumed };
}

function countedKgOf(
  basis: Basis | "",
  qty: number,
  monthKey: string | null,
  key: string,
  cons: Consumption,
  currentMonth: string,
): number {
  if (basis === "Opening" || basis === "Adjustment" || basis === "Confirmed") return qty;
  if (basis === "Forecast") {
    if (!monthKey || monthKey < currentMonth) return 0;
    const f = cons.forecast.get(key) ?? 0;
    if (f === 0) return 0;
    const c = cons.consumed.get(key) ?? 0;
    return (qty * Math.max(0, f - c)) / f;
  }
  return 0;
}

function gwpOf(product: Product | undefined): number {
  return num(product?.gwp);
}

function addTo(map: PositionKg, key: string, value: number | null) {
  if (value === null) {
    map[key] = null;
    return;
  }
  const prev = map[key];
  map[key] = prev === null ? null : (prev ?? 0) + value;
}

// ---------- Purchases ----------

/** R6 – position a recipe component of a purchase line falls into (null = none) */
function purchasePosition(
  component: string,
  line: Pick<PurchaseInput, "product" | "origin">,
  ctx: Ctx,
): string | null {
  const comp = ctx.products.get(component);
  if (!comp) return null;
  if (comp.splitEuCn) {
    if (line.origin === "EU") return `${component} EU`;
    if (line.origin === "CN") return `${component} CN`;
    return null;
  }
  if (comp.aerosolGradeProduct) {
    return line.product === comp.aerosolGradeProduct ? comp.aerosolGradeProduct : component;
  }
  return component;
}

export function computePurchaseLines(inputs: PurchaseInput[], ctx: Ctx): PurchaseLine[] {
  const pre = inputs.map((l) => {
    const monthKey = l.deliveryDate ? monthKeyOf(l.deliveryDate) : null;
    const effProb = effectiveProbability(l.prob, l.status, ctx);
    const basis = basisOf(l.type, l.status, effProb, ctx);
    return { l, monthKey, effProb, basis };
  });

  const cons = consumeForecast(
    pre.map(({ l, monthKey, basis }) => ({
      key: `${l.product}|${l.origin ?? ""}|${monthKey ?? ""}`,
      basis,
      type: l.type,
      qty: num(l.qty),
      countsAsConfirmed: "Purchase",
    })),
    ctx.adjustmentsConsumeForecast,
  );

  return pre.map(({ l, monthKey, effProb, basis }) => {
    const product = ctx.products.get(l.product);
    const qty = num(l.qty);
    const amount = l.type === "Purchase" || l.type === "Opening" ? qty * num(l.price) : 0;
    const key = `${l.product}|${l.origin ?? ""}|${monthKey ?? ""}`;
    const countedKg = countedKgOf(basis, qty, monthKey, key, cons, ctx.currentMonth);
    const countedAmount = qty === 0 ? 0 : (amount * countedKg) / qty;
    const tco2eq = (qty * gwpOf(product)) / 1000;
    const quotaTco2eq =
      l.type === "Purchase" && l.origin === "CN" ? (countedKg * gwpOf(product)) / 1000 : 0;

    const positions: PositionKg = {};
    const pendingOpening = l.type === "Opening" && l.qty === null;
    for (const { component, share } of ctx.stockRecipe.get(l.product) ?? []) {
      const pos = purchasePosition(component, l, ctx);
      if (pos) addTo(positions, pos, pendingOpening ? null : countedKg * share);
    }

    return {
      ...l,
      category: product?.category ?? "",
      monthKey,
      year: l.deliveryDate ? yearOf(l.deliveryDate) : null,
      month: l.deliveryDate ? monthOf(l.deliveryDate) : null,
      basis,
      effProb,
      amount,
      weightedAmount: amount * effProb,
      countedKg,
      countedAmount,
      tco2eq,
      quotaTco2eq,
      positions,
    };
  });
}

// ---------- Sales ----------

/** Aerosol fraction `a` of a sales line for the ze component (R7); undefined if the line has none */
function aerosolFraction(
  line: Pick<SaleInput, "product" | "aerosolPct">,
  component: string,
  comp: Product,
): number | null {
  if (line.product === comp.aerosolGradeProduct) return 1;
  if (line.product === component) return 0;
  return line.aerosolPct;
}

function isFraction(a: number | null): a is number {
  return typeof a === "number" && Number.isFinite(a) && a >= 0 && a <= 1;
}

function euShare(line: SaleInput, component: string, comp: Product): number {
  const v = line.euPct[component];
  if (v !== null && v !== undefined) return v;
  return comp.defaultEuPct ?? 1;
}

export function computeSaleLines(inputs: SaleInput[], ctx: Ctx): SaleLine[] {
  const pre = inputs.map((l) => {
    const monthKey = l.date ? monthKeyOf(l.date) : null;
    // the line's own channel wins; otherwise the market's (DOMAIN_RULES §1)
    const channel: Channel | "" =
      l.channel ?? (l.market ? ctx.markets.get(l.market)?.channel : undefined) ?? "";
    const effProb = effectiveProbability(l.prob, l.status, ctx);
    const basis = basisOf(l.type, l.status, effProb, ctx);
    return { l, monthKey, channel, effProb, basis };
  });

  const cons = consumeForecast(
    pre.map(({ l, monthKey, channel, basis }) => ({
      key: `${l.product}|${channel}|${monthKey ?? ""}`,
      basis,
      type: l.type,
      qty: num(l.qty),
      countsAsConfirmed: "Sale",
    })),
    ctx.adjustmentsConsumeForecast,
  );

  return pre.map(({ l, monthKey, channel, effProb, basis }) => {
    const product = ctx.products.get(l.product);
    const qty = num(l.qty);
    const amount = l.type === "Sale" ? qty * num(l.price) : 0;
    const key = `${l.product}|${channel}|${monthKey ?? ""}`;
    const countedKg = countedKgOf(basis, qty, monthKey, key, cons, ctx.currentMonth);
    const countedAmount = qty === 0 ? 0 : (amount * countedKg) / qty;

    const positions: PositionKg = {};
    let zeValid = true;
    for (const { component, share } of ctx.stockRecipe.get(l.product) ?? []) {
      const comp = ctx.products.get(component);
      if (!comp) continue;
      if (comp.splitEuCn) {
        const eu = euShare(l, component, comp);
        addTo(positions, `${component} EU`, countedKg * share * eu);
        addTo(positions, `${component} CN`, countedKg * share * (1 - eu));
      } else if (comp.aerosolGradeProduct) {
        const a = aerosolFraction(l, component, comp);
        if (isFraction(a)) {
          addTo(positions, component, countedKg * share * (1 - a));
          addTo(positions, comp.aerosolGradeProduct, countedKg * share * a);
        } else {
          zeValid = false;
          addTo(positions, component, null);
          addTo(positions, comp.aerosolGradeProduct, null);
        }
      } else {
        addTo(positions, component, countedKg * share);
      }
    }

    // R8 – sales origin
    let a = 0;
    let b = 0;
    for (const { component, share } of ctx.stockRecipe.get(l.product) ?? []) {
      const comp = ctx.products.get(component);
      if (!comp?.splitEuCn) continue;
      const eu = euShare(l, component, comp);
      a += share * eu;
      b += share * (1 - eu);
    }
    const salesOrigin: SalesOrigin =
      a + b === 0 ? "n/a" : b === 0 ? "EU" : a === 0 ? "CN" : "Mixed";

    return {
      ...l,
      channel,
      category: product?.category ?? "",
      productKey: productKey(l.product, l.reclaimed),
      monthKey,
      year: l.date ? yearOf(l.date) : null,
      month: l.date ? monthOf(l.date) : null,
      basis,
      effProb,
      amount,
      weightedAmount: amount * effProb,
      countedKg,
      countedAmount,
      tco2eq: (qty * gwpOf(product)) / 1000,
      quotaTco2eq: 0,
      positions,
      salesOrigin,
      zeValid,
      cost: null,
      margin: null,
      marginPct: null,
    };
  });
}
