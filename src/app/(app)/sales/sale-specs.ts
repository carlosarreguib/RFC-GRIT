import { calcNumber, calcPercent, calcText } from "@/components/grid/calc-cols";
import type { ColSpec } from "@/components/grid/col-spec";
import type { SaleRow } from "@/lib/data/grid-types";
import { PERMISSIONS, type Role } from "@/lib/permissions";

/** Components that have a "% EU" column in the Excel (and here). */
export const EU_COMPONENTS = [
  { id: "euR134a", product: "R-134a" },
  { id: "euR410A", product: "R-410A" },
  { id: "euR125", product: "R-125" },
  { id: "euR32", product: "R-32" },
  { id: "euR227ea", product: "R-227ea" },
] as const;

/** Editable columns follow the Excel order (A–S), then the engine's read-only columns. */
export function saleSpecs(role: Role): ColSpec<SaleRow>[] {
  const types = PERMISSIONS.saleTypes[role];
  const set =
    <K extends keyof SaleRow>(k: K) =>
    (r: SaleRow, v: unknown): SaleRow => ({ ...r, [k]: v });
  const productMaster = (
    r: SaleRow,
    products: { name: string; splitComponents: string[]; needsAerosolPct: boolean }[],
  ) => products.find((p) => p.name === r.product);

  const euColumns: ColSpec<SaleRow>[] = EU_COMPONENTS.map(({ id, product }) => ({
    id,
    label: id,
    issueField: "euPct",
    width: 80,
    kind: "percent" as const,
    get: (r: SaleRow) => r.euPct[product] ?? null,
    set: (r: SaleRow, v: unknown) => ({
      ...r,
      euPct: { ...r.euPct, [product]: v as number | null },
    }),
    // only meaningful when the product's recipe contains that split component
    disabled: (r: SaleRow, ctx) =>
      !productMaster(r, ctx.masters.products)?.splitComponents.includes(product),
  }));

  return [
    {
      id: "type",
      label: "type",
      width: 90,
      sticky: true,
      kind: "combo",
      get: (r) => r.type,
      set: set("type"),
      options: () => (types.length ? types : ["Sale", "Adjustment"]),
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
      id: "date",
      label: "date",
      width: 92,
      sticky: true,
      kind: "date",
      get: (r) => r.date,
      set: set("date"),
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
      id: "market",
      label: "market",
      width: 90,
      kind: "combo",
      get: (r) => r.market,
      set: set("market"),
      options: (c) => c.masters.markets.map((m) => m.name),
    },
    {
      id: "customer",
      label: "customer",
      width: 190,
      kind: "combo",
      get: (r) => r.customer,
      set: set("customer"),
      options: (c) => c.masters.companies.filter((x) => x.role !== "Supplier").map((x) => x.name),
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
    ...euColumns,
    {
      id: "aerosolPct",
      label: "aerosolPct",
      width: 90,
      kind: "percent",
      get: (r) => r.aerosolPct,
      set: set("aerosolPct"),
      // only for mixtures that contain ze (R-1234ze itself and its aerosol grade need none)
      disabled: (r, ctx) => !productMaster(r, ctx.masters.products)?.needsAerosolPct,
    },
    {
      id: "notes",
      label: "notes",
      width: 180,
      kind: "text",
      get: (r) => r.notes,
      set: set("notes"),
    },
    // ---- calculated by the engine
    calcText("channel", "channel", 90, (r) => r.channel),
    calcText("category", "category", 80, (r) => r.category),
    calcText("productKey", "productKey", 130, (r) => r.productKey),
    calcText("basis", "basis", 90, (r) => r.basis),
    calcPercent("effProb", "effProb", 80, (r) => r.effProb),
    calcNumber("amount", "amount", 110, (r) => r.amount, 2),
    calcNumber("weightedAmount", "weightedAmount", 120, (r) => r.weightedAmount, 2),
    calcNumber("countedKg", "countedKg", 100, (r) => r.countedKg, 3),
    calcNumber("countedAmount", "countedAmount", 120, (r) => r.countedAmount, 2),
    calcText("salesOrigin", "salesOrigin", 90, (r) => r.salesOrigin),
    calcNumber("cost", "cost", 100, (r) => r.cost, 2),
    calcNumber("margin", "margin", 100, (r) => r.margin, 2),
    calcPercent("marginPct", "marginPct", 80, (r) => r.marginPct),
  ];
}
