import { productKey } from "./product-key";
import type { Movement, PurchaseLine, SaleLine } from "./types";

/** DOMAIN_RULES §5.1 – one row per purchase/sale line, sorted by date (stable). */
export function buildMovements(purchases: PurchaseLine[], sales: SaleLine[]): Movement[] {
  const out: Movement[] = [];

  for (const l of purchases) {
    if (!l.deliveryDate || !l.monthKey) continue;
    out.push({
      source: "Purchases",
      lineId: l.id,
      type: l.type === "Adjustment" ? "Adjustment in" : l.type,
      date: l.deliveryDate,
      monthKey: l.monthKey,
      year: l.year!,
      month: l.month!,
      product: l.product,
      productKey: productKey(l.product, l.reclaimed),
      category: l.category,
      reclaimed: l.reclaimed,
      company: l.supplier,
      rep: l.rep,
      market: null,
      channel: "",
      origin: l.origin,
      incoterm: l.incoterm,
      status: l.status,
      basis: l.basis,
      qtyKg: l.qty ?? 0,
      price: l.price,
      amount: l.amount,
      countedKg: l.countedKg,
      countedAmount: l.countedAmount,
      weightedAmount: l.weightedAmount,
      cost: null,
      margin: null,
      tco2eq: l.tco2eq,
      quotaTco2eq: l.quotaTco2eq,
      notes: l.notes,
    });
  }

  for (const l of sales) {
    if (!l.date || !l.monthKey) continue;
    out.push({
      source: "Sales",
      lineId: l.id,
      type: l.type === "Adjustment" ? "Adjustment out" : "Sale",
      date: l.date,
      monthKey: l.monthKey,
      year: l.year!,
      month: l.month!,
      product: l.product,
      productKey: l.productKey,
      category: l.category,
      reclaimed: l.reclaimed,
      company: l.customer,
      rep: l.rep,
      market: l.market,
      channel: l.channel,
      origin: l.salesOrigin,
      incoterm: l.incoterm,
      status: l.status,
      basis: l.basis,
      qtyKg: l.qty ?? 0,
      price: l.price,
      amount: l.amount,
      countedKg: l.countedKg,
      countedAmount: l.countedAmount,
      weightedAmount: l.weightedAmount,
      cost: l.cost,
      margin: l.margin,
      tco2eq: l.tco2eq,
      quotaTco2eq: l.quotaTco2eq,
      notes: l.notes,
    });
  }

  return out
    .map((m, i) => [m, i] as const)
    .sort((a, b) => (a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : a[1] - b[1]))
    .map(([m]) => m);
}
