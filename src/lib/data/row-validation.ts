import {
  envFromData,
  validatePurchase,
  validateSale,
  type FieldIssue,
  type ValidationData,
} from "@/engine";
import type { PurchaseRow, SaleRow } from "./grid-types";

/** Names that exist in the master data (a typed/pasted name must be one of them). */
export interface RefSets {
  products: ReadonlySet<string>;
  companies: ReadonlySet<string>;
  reps: ReadonlySet<string>;
  statuses: ReadonlySet<string>;
  markets: ReadonlySet<string>;
  incoterms: ReadonlySet<string>;
}

const unknown = (
  out: FieldIssue[],
  field: string,
  value: string | null,
  set: ReadonlySet<string>,
) => {
  if (value !== null && value !== "" && !set.has(value)) out.push({ field, code: "unknown" });
};

/** Same function runs in the browser (live red cells) and in the server action (authoritative). */
export function validatePurchaseRow(
  row: PurchaseRow,
  data: ValidationData,
  refs: RefSets,
): FieldIssue[] {
  const out = validatePurchase(row, envFromData(data));
  unknown(out, "product", row.product, refs.products);
  unknown(out, "supplier", row.supplier, refs.companies);
  unknown(out, "rep", row.rep, refs.reps);
  unknown(out, "status", row.status, refs.statuses);
  unknown(out, "incoterm", row.incoterm, refs.incoterms);
  if (row.origin !== null && row.origin !== "EU" && row.origin !== "CN")
    out.push({ field: "origin", code: "unknown" });
  if (!["Purchase", "Opening", "Adjustment"].includes(row.type))
    out.push({ field: "type", code: "unknown" });
  return out;
}

export function validateSaleRow(row: SaleRow, data: ValidationData, refs: RefSets): FieldIssue[] {
  const out = validateSale({ ...row, channel: row.channel || null }, envFromData(data));
  unknown(out, "product", row.product, refs.products);
  unknown(out, "customer", row.customer, refs.companies);
  unknown(out, "rep", row.rep, refs.reps);
  unknown(out, "status", row.status, refs.statuses);
  unknown(out, "market", row.market, refs.markets);
  unknown(out, "incoterm", row.incoterm, refs.incoterms);
  if (!["Sale", "Adjustment"].includes(row.type)) out.push({ field: "type", code: "unknown" });
  return out;
}
