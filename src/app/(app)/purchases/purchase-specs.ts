import { calcNumber, calcPercent, calcText } from "@/components/grid/calc-cols";
import type { ColSpec } from "@/components/grid/col-spec";
import type { PurchaseRow } from "@/lib/data/grid-types";
import { PERMISSIONS, type Role } from "@/lib/permissions";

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
      width: 90,
      sticky: true,
      kind: "combo",
      get: (r) => r.type,
      set: set("type"),
      options: () => (types.length ? types : allTypes),
    },
    {
      id: "rep",
      label: "rep",
      width: 55,
      sticky: true,
      kind: "combo",
      get: (r) => r.rep,
      set: set("rep"),
      options: (c) => c.masters.reps,
    },
    {
      id: "orderDate",
      label: "orderDate",
      width: 92,
      sticky: true,
      kind: "date",
      get: (r) => r.orderDate,
      set: set("orderDate"),
    },
    {
      id: "deliveryDate",
      label: "deliveryDate",
      width: 92,
      sticky: true,
      kind: "date",
      get: (r) => r.deliveryDate,
      set: set("deliveryDate"),
    },
    {
      id: "product",
      label: "product",
      width: 130,
      sticky: true,
      kind: "combo",
      get: (r) => r.product,
      set: set("product"),
      options: (c) => c.masters.products.map((p) => p.name),
    },
    {
      id: "reclaimed",
      label: "reclaimed",
      width: 70,
      kind: "bool",
      get: (r) => r.reclaimed,
      set: set("reclaimed"),
    },
    { id: "qty", label: "qty", width: 100, kind: "number", get: (r) => r.qty, set: set("qty") },
    {
      id: "origin",
      label: "origin",
      width: 70,
      kind: "combo",
      get: (r) => r.origin,
      set: set("origin"),
      options: () => ORIGINS,
    },
    {
      id: "supplier",
      label: "supplier",
      width: 170,
      kind: "combo",
      get: (r) => r.supplier,
      set: set("supplier"),
      options: (c) => c.masters.companies.filter((x) => x.role !== "Customer").map((x) => x.name),
    },
    {
      id: "price",
      label: "price",
      width: 90,
      kind: "number",
      get: (r) => r.price,
      set: set("price"),
    },
    {
      id: "incoterm",
      label: "incoterm",
      width: 80,
      kind: "combo",
      get: (r) => r.incoterm,
      set: set("incoterm"),
      options: (c) => c.masters.incoterms,
    },
    {
      id: "status",
      label: "status",
      width: 120,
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
    calcText("category", "category", 80, (r) => r.category),
    calcText("basis", "basis", 90, (r) => r.basis),
    calcPercent("effProb", "effProb", 80, (r) => r.effProb),
    calcNumber("amount", "amount", 110, (r) => r.amount, 2),
    calcNumber("countedKg", "countedKg", 100, (r) => r.countedKg, 3),
    calcNumber("countedAmount", "countedAmount", 120, (r) => r.countedAmount, 2),
    calcNumber("tco2eq", "tco2eq", 90, (r) => r.tco2eq, 1),
    calcNumber("quotaTco2eq", "quotaTco2eq", 100, (r) => r.quotaTco2eq, 1),
  ];
}
