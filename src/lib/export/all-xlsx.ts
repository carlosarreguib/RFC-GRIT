import { purchaseRow, saleRow } from "@/lib/data/grid-rows";
import type { EngineResult } from "@/engine";
import { purchaseSpecs } from "@/app/(app)/purchases/purchase-specs";
import { saleSpecs } from "@/app/(app)/sales/sale-specs";
import type { ExportCtx } from "./context";
import { gridXlsxColumns } from "./grid-xlsx";
import { addKeyValues, addTable, isoToDate, newWorkbook, toBuffer } from "./xlsx";

export interface AllExtras {
  companies: Array<{ name: string; role: string | null; market: string | null }>;
  reps: Array<{ code: string; name: string | null; active: boolean }>;
  incoterms: string[];
}

/**
 * Complete export (admin): every input table in its own sheet. Purchases and Sales keep the Excel
 * input-column order, so the file is a readable backup of what the database stores.
 */
export async function allWorkbook(
  r: EngineResult,
  extras: AllExtras,
  ctx: ExportCtx,
): Promise<Buffer> {
  const { t } = ctx;
  const { settings, statuses, markets, products } = r.input;
  const wb = newWorkbook(ctx, t("export.fullTitle"));

  addKeyValues(
    wb,
    "Settings",
    `${t("app.name")} – ${t("export.fullTitle")}`,
    [
      [t("export.generated"), ctx.generated],
      [t("export.user"), ctx.user],
    ],
    [
      { label: t("settings.openingDate"), value: settings.openingDate },
      { label: t("settings.override"), value: settings.currentMonthOverride ?? "" },
      { label: t("settings.threshold"), value: settings.pipelineThreshold, kind: "percent" },
    ],
    { label: t("export.indicator"), value: t("export.value"), unit: t("export.unit") },
  );

  addTable(
    wb,
    "Quotas",
    [
      { header: t("settings.year"), width: 8, value: (q: [string, number | null]) => Number(q[0]) },
      { header: t("settings.quota"), width: 16, kind: "int", value: (q) => q[1] },
    ],
    Object.entries(settings.quotas),
  );

  addTable(
    wb,
    "Statuses",
    [
      { header: t("settings.status"), width: 18, value: (s: (typeof statuses)[number]) => s.name },
      { header: t("settings.basis"), width: 12, value: (s) => s.basis },
      {
        header: t("settings.probability"),
        width: 14,
        kind: "percent",
        value: (s) => s.probability,
      },
    ],
    statuses,
  );

  addTable(
    wb,
    "Markets",
    [
      { header: t("settings.market"), width: 14, value: (m: (typeof markets)[number]) => m.name },
      { header: t("settings.channel"), width: 14, value: (m) => m.channel },
    ],
    markets,
  );

  addTable(
    wb,
    "Reps",
    [
      { header: t("settings.code"), width: 10, value: (x: AllExtras["reps"][number]) => x.code },
      { header: t("settings.repName"), width: 24, value: (x) => x.name },
      {
        header: t("settings.active"),
        width: 9,
        value: (x) => (x.active ? t("grid.yes") : t("grid.no")),
      },
    ],
    extras.reps,
  );

  addTable(
    wb,
    "Incoterms",
    [{ header: t("settings.incoterm"), width: 12, value: (c: string) => c }],
    extras.incoterms,
  );

  addTable(
    wb,
    "Companies",
    [
      {
        header: t("companies.name"),
        width: 34,
        value: (c: AllExtras["companies"][number]) => c.name,
      },
      { header: t("companies.role"), width: 12, value: (c) => c.role },
      { header: t("companies.market"), width: 10, value: (c) => c.market },
    ],
    extras.companies,
  );

  addTable(
    wb,
    "Products",
    [
      { header: t("products.name"), width: 18, value: (p: (typeof products)[number]) => p.name },
      { header: t("products.tradeName"), width: 18, value: (p) => p.tradeName },
      { header: t("products.safetyClass"), width: 10, value: (p) => p.safetyClass },
      { header: t("products.category"), width: 10, value: (p) => p.category },
      {
        header: t("products.stock"),
        width: 8,
        value: (p) => (p.isStock ? t("grid.yes") : t("grid.no")),
      },
      { header: t("products.stockOrder"), width: 8, kind: "int", value: (p) => p.stockOrder },
      {
        header: t("products.split"),
        width: 8,
        value: (p) => (p.splitEuCn ? t("grid.yes") : t("grid.no")),
      },
      { header: t("products.defaultEu"), width: 12, kind: "percent", value: (p) => p.defaultEuPct },
      { header: t("products.gwp"), width: 10, kind: "num6", value: (p) => p.gwp },
      { header: t("products.stdCost"), width: 12, kind: "num2", value: (p) => p.stdCost },
      { header: t("products.aerosolGrade"), width: 16, value: (p) => p.aerosolGradeProduct },
    ],
    products,
  );

  addTable(
    wb,
    "Recipes",
    [
      {
        header: t("products.name"),
        width: 18,
        value: (x: { product: string; component: string; share: number }) => x.product,
      },
      { header: t("products.recipeEditor.component"), width: 18, value: (x) => x.component },
      {
        header: t("products.recipeEditor.share"),
        width: 12,
        kind: "percent",
        value: (x) => x.share,
      },
    ],
    products.flatMap((p) =>
      Object.entries(p.recipe).map(([component, share]) => ({ product: p.name, component, share })),
    ),
  );

  const pSpecs = purchaseSpecs("admin").filter((s) => s.kind !== "calc");
  addTable(wb, "Purchases", gridXlsxColumns(pSpecs, ctx), r.purchases.map(purchaseRow));
  const sSpecs = saleSpecs("admin").filter((s) => s.kind !== "calc");
  addTable(wb, "Sales", gridXlsxColumns(sSpecs, ctx), r.sales.map(saleRow));

  void isoToDate;
  return toBuffer(wb);
}
