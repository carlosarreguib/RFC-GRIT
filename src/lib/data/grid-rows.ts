import {
  validationData,
  type EngineResult,
  type PurchaseLine,
  type SaleLine,
} from "@/engine";
import type { GridMasters, GridRange, ProductMaster, PurchaseRow, SaleRow } from "./grid-types";

export function purchaseRow(l: PurchaseLine): PurchaseRow {
  return {
    id: l.id,
    updatedAt: l.updatedAt ?? null,
    type: l.type,
    rep: l.rep,
    orderDate: l.orderDate,
    deliveryDate: l.deliveryDate,
    product: l.product,
    reclaimed: l.reclaimed,
    qty: l.qty,
    origin: l.origin,
    supplier: l.supplier,
    price: l.price,
    incoterm: l.incoterm,
    status: l.status,
    prob: l.prob,
    notes: l.notes,
    category: l.category,
    basis: l.basis,
    effProb: l.effProb,
    amount: l.amount,
    countedKg: l.countedKg,
    countedAmount: l.countedAmount,
    tco2eq: l.tco2eq,
    quotaTco2eq: l.quotaTco2eq,
    positions: l.positions,
  };
}

export function saleRow(l: SaleLine): SaleRow {
  return {
    id: l.id,
    updatedAt: l.updatedAt ?? null,
    type: l.type,
    rep: l.rep,
    date: l.date,
    product: l.product,
    reclaimed: l.reclaimed,
    qty: l.qty,
    market: l.market,
    customer: l.customer,
    price: l.price,
    incoterm: l.incoterm,
    status: l.status,
    prob: l.prob,
    euPct: l.euPct,
    aerosolPct: l.aerosolPct,
    notes: l.notes,
    channel: l.channel,
    category: l.category,
    productKey: l.productKey,
    basis: l.basis,
    effProb: l.effProb,
    amount: l.amount,
    weightedAmount: l.weightedAmount,
    countedKg: l.countedKg,
    countedAmount: l.countedAmount,
    positions: l.positions,
    salesOrigin: l.salesOrigin,
    cost: l.cost,
    margin: l.margin,
    marginPct: l.marginPct,
  };
}

/** Default view: the year of the current month and the next one (PLAN, phase 6). */
export function inRange(year: number | null, range: GridRange, currentMonth: string): boolean {
  if (range === "all") return true;
  const y = Number(currentMonth.slice(0, 4));
  return year === y || year === y + 1;
}

export function buildMasters(
  r: EngineResult,
  companies: Array<{ name: string; role: string | null }>,
  reps: string[],
  incoterms: string[],
): GridMasters {
  const { products, statuses, markets, settings } = r.input;
  const productMasters: ProductMaster[] = products.map((p) => {
    const stock = r.ctx.stockRecipe.get(p.name) ?? [];
    const isZe = r.zeProducts.has(p.name);
    return {
      name: p.name,
      category: p.category,
      splitComponents: stock
        .map((c) => c.component)
        .filter((c) => r.ctx.products.get(c)?.splitEuCn),
      needsAerosolPct:
        !isZe && stock.some((c) => !!r.ctx.products.get(c.component)?.aerosolGradeProduct),
    };
  });
  return {
    products: productMasters,
    companies,
    reps,
    statuses,
    markets,
    incoterms,
    splitProducts: products.filter((p) => p.splitEuCn && p.isStock).map((p) => p.name),
    validation: validationData(products, statuses),
    openingDate: settings.openingDate,
    currentMonth: r.currentMonth,
  };
}
