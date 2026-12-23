import { calcNumber, calcPercent, calcText } from "@/components/grid/calc-cols";
import type { ColSpec } from "@/components/grid/col-spec";
import type { SaleRow } from "@/lib/data/grid-types";
import { PERMISSIONS, type Role } from "@/lib/permissions";
import { withProduct } from "@/lib/data/regenerated";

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
    width: 110,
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
      width: 88,
      kind: "combo",
      get: (r) => r.type,
      set: set("type"),
      options: () => (types.length ? types : ["Sale", "Adjustment"]),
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
      id: "date",
      label: "date",
      width: 92,
      kind: "date",
      get: (r) => r.date,
      set: set("date"),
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
      id: "market",
      label: "market",
      width: 90,
      kind: "combo",
      get: (r) => r.market,
      set: set("market"),
      options: (c) => c.masters.markets.map((m) => m.name),
    },
    {
      id: "channel",
      label: "channel",
      width: 110,
      kind: "combo",
      // not in the Excel's column order: pasting leaves it empty and the market's channel applies
      paste: false,
      get: (r) => r.channel || null,
      set: (r, v) => ({ ...r, channel: (v as SaleRow["channel"] | null) ?? "" }),
      options: () => ["Integration", "Distribution"],
    },
    {
      id: "customer",
      label: "customer",
      width: 190,
      kind: "combo",
      get: (r) => r.customer,
      // a new customer proposes its default channel (still editable)
      set: (r, v, ctx) => {
        const customer = (v as string | null) ?? null;
        if (customer === r.customer) return r;
        const def = ctx?.masters.companies.find((x) => x.name === customer)?.defaultChannel;
        return { ...r, customer, channel: def ?? r.channel };
      },
      options: (c) => c.masters.companies.filter((x) => x.role !== "Supplier").map((x) => x.name),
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
    ...euColumns,
    {
      id: "aerosolPct",
      label: "aerosolPct",
      width: 110,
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
    calcText("category", "category", 92, (r) => r.category),
    calcText("productKey", "productKey", 130, (r) => r.productKey),
    calcText("basis", "basis", 90, (r) => r.basis),
    calcPercent("effProb", "effProb", 124, (r) => r.effProb),
    calcNumber("amount", "amount", 110, (r) => r.amount, 0),
    calcNumber("weightedAmount", "weightedAmount", 132, (r) => r.weightedAmount, 0),
    calcNumber("countedKg", "countedKg", 106, (r) => r.countedKg, 0),
    calcNumber("countedAmount", "countedAmount", 144, (r) => r.countedAmount, 0),
    calcText("salesOrigin", "salesOrigin", 112, (r) => r.salesOrigin),
    calcNumber("cost", "cost", 100, (r) => r.cost, 0),
    calcNumber("margin", "margin", 100, (r) => r.margin, 0),
    calcPercent("marginPct", "marginPct", 86, (r) => r.marginPct),
  ];
}
