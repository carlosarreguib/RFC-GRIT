import { z } from "zod";

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().max(2000);
const money = z.number().finite().nonnegative();
const fraction = z.number().finite().min(0).max(1);

/** Shape of what the grids send when saving a row (the calculated columns are never accepted). */
export const purchaseWriteSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["Purchase", "Opening", "Adjustment"]),
  rep: text.nullable(),
  orderDate: iso.nullable(),
  deliveryDate: iso.nullable(),
  product: z.string().min(1).max(200),
  reclaimed: z.boolean(),
  qty: z.number().finite().nullable(),
  origin: z.enum(["EU", "CN"]).nullable(),
  supplier: text.nullable(),
  price: money.nullable(),
  incoterm: text.nullable(),
  status: text.nullable(),
  prob: fraction.nullable(),
  notes: text.nullable(),
}).refine((r) => r.qty === null || r.qty >= 0 || r.type === "Adjustment", {
  path: ["qty"],
  message: "only an Adjustment can be negative",
});

export const saleWriteSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["Sale", "Adjustment"]),
  rep: text.nullable(),
  date: iso.nullable(),
  product: z.string().min(1).max(200),
  reclaimed: z.boolean(),
  qty: money.nullable(),
  market: text.nullable(),
  // "" = not set (the market's channel applies)
  channel: z.enum(["Integration", "Distribution", ""]).nullable(),
  customer: text.nullable(),
  price: money.nullable(),
  incoterm: text.nullable(),
  status: text.nullable(),
  prob: fraction.nullable(),
  euPct: z.record(z.string(), fraction.nullable()),
  aerosolPct: fraction.nullable(),
  notes: text.nullable(),
});

export type PurchaseWrite = z.infer<typeof purchaseWriteSchema>;
export type SaleWrite = z.infer<typeof saleWriteSchema>;
