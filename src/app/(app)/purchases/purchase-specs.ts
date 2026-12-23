import { calcNumber, calcPercent, calcText } from "@/components/grid/calc-cols";
import type { ColSpec } from "@/components/grid/col-spec";
import type { PurchaseRow } from "@/lib/data/grid-types";
import { PERMISSIONS, type Role } from "@/lib/permissions";
import { withProduct } from "@/lib/data/regenerated";

const ORIGINS = ["EU", "CN"] as const;

/** Editable columns follow the Excel order (A–N), then the engine's read-only columns. */
export function purchaseSpecs(role: Role): ColSpec<PurchaseRow>[] {
  const types = PERMISSIONS.purchaseTypes[role];
  const allTypes = ["Purchase", "Opening", "Adjustment"];
  const set =
    <K extends keyof PurchaseRow>(k: K) =>
    (r: PurchaseRow, v: unknown): PurchaseRow => ({ ...r, [k]: v });

  return [
    {
      id: "type",
      label: "type",
      width: 88,
      kind: "combo",
      get: (r) => r.type,
      set: set("type"),
      options: () => (types.length ? types : allTypes),
    },
    {
      id: "rep",
      label: "rep",
      width: 68,
      kind: "combo",
      get: (r) => r.rep,
      set: set("rep"),
      options: (c) => c.masters.reps,
    },
    {
      id: "orderDate",
      label: "orderDate",
      width: 92,
      kind: "date",
      get: (r) => r.orderDate,
      set: set("orderDate"),
    },
    {
      id: "deliveryDate",
      label: "deliveryDate",
      width: 92,
      kind: "date",
      get: (r) => r.deliveryDate,
      set: set("deliveryDate"),
    },
    {
      id: "product",
      label: "product",
      width: 118,
      kind: "combo",
      get: (r) => r.product,
      // a regenerated product ("R-xxx Reg") ticks "reclaimed"
      set: (r, v) => withProduct(r, v as string),
      options: (c) => c.masters.products.map((p) => p.name),
    },
    {
      id: "reclaimed",
      label: "reclaimed",
      width: 84,
      kind: "bool",
      get: (r) => r.reclaimed,
      set: set("reclaimed"),
    },
    { id: "qty", label: "qty", width: 118, kind: "number", get: (r) => r.qty, set: set("qty") },
    {
      id: "origin",
      label: "origin",
      width: 72,
      kind: "combo",
      get: (r) => r.origin,
      set: set("origin"),
      options: () => ORIGINS,
    },
    {
      id: "supplier",
      label: "supplier",
      width: 290,
      kind: "combo",
      get: (r) => r.supplier,
      set: set("supplier"),
      options: (c) => c.masters.companies.filter((x) => x.role !== "Customer").map((x) => x.name),
    },
    {
      id: "price",
      label: "price",
      width: 118,
      kind: "number",
      get: (r) => r.price,
      decimals: 2,
      set: set("price"),
    },
    {
      id: "incoterm",
      label: "incoterm",
      width: 86,
      kind: "combo",
      get: (r) => r.incoterm,
      set: set("incoterm"),
      options: (c) => c.masters.incoterms,
    },
    {
      id: "status",
      label: "status",
      width: 110,
      kind: "combo",
      get: (r) => r.status,
      set: set("status"),
      options: (c) => c.masters.statuses.map((s) => s.name),
    },
    { id: "prob", label: "prob", width: 70, kind: "percent", get: (r) => r.prob, set: set("prob") },
    {
      id: "notes",
      label: "notes",
      width: 180,
      kind: "text",
      get: (r) => r.notes,
      set: set("notes"),
    },
    // ---- calculated by the engine
    calcText("category", "category", 92, (r) => r.category),
    calcText("basis", "basis", 90, (r) => r.basis),
    calcPercent("effProb", "effProb", 124, (r) => r.effProb),
    calcNumber("amount", "amount", 110, (r) => r.amount, 0),
    calcNumber("countedKg", "countedKg", 106, (r) => r.countedKg, 0),
    calcNumber("countedAmount", "countedAmount", 144, (r) => r.countedAmount, 0),
    calcNumber("tco2eq", "tco2eq", 90, (r) => r.tco2eq, 0),
    calcNumber("quotaTco2eq", "quotaTco2eq", 112, (r) => r.quotaTco2eq, 0),
  ];
}
