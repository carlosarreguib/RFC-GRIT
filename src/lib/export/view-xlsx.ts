import type {
  DashboardResult,
  EngineResult,
  MonthFlow,
  Movement,
  PurchaseForecastResult,
  SalesForecastResult,
} from "@/engine";
import { kpiList } from "@/lib/view/kpis";
import type { ExportCtx } from "./context";
import { addKeyValues, addTable, isoToDate, newWorkbook, toBuffer, type XCol } from "./xlsx";

type Filters = Array<[label: string, value: string]>;

const monthCols = <R>(
  ctx: ExportCtx,
  year: number,
  get: (r: R) => number[],
  kind: XCol<R>["kind"],
): XCol<R>[] =>
  Array.from({ length: 12 }, (_, i) => ({
    header: ctx.f.monthShort(year, i + 1),
    width: 11,
    kind,
    value: (r: R) => get(r)[i] ?? 0,
  }));

const meta = (ctx: ExportCtx, filters?: Filters): Array<[string, string]> => [
  [ctx.t("export.generated"), ctx.generated],
  [ctx.t("export.user"), ctx.user],
  ...(filters && filters.length > 0
    ? ([[ctx.t("export.filters"), filters.map(([k, v]) => `${k}: ${v}`).join(" · ")]] as Array<
        [string, string]
      >)
    : ([[ctx.t("export.filters"), ctx.t("export.noFilters")]] as Array<[string, string]>)),
];

// ------------------------------------------------------------------ Dashboard
export async function dashboardWorkbook(
  r: EngineResult,
  d: DashboardResult,
  filters: Filters,
  ctx: ExportCtx,
): Promise<Buffer> {
  const { t, f } = ctx;
  const wb = newWorkbook(ctx, t("dashboard.title"));

  addKeyValues(
    wb,
    t("export.sheets.summary"),
    `${t("app.name")} – ${t("dashboard.title")}`,
    meta(ctx, filters),
    kpiList(d.kpis).map((k) => ({
      label: t(`dashboard.kpi.${k.label}`),
      value: k.value,
      unit: k.unit,
      kind:
        k.kind === "int"
          ? "int"
          : k.kind === "percent"
            ? "percent"
            : k.kind === "num2"
              ? "num2"
              : "num1",
    })),
    { label: t("export.indicator"), value: t("export.value"), unit: t("export.unit") },
  );

  const mov = (key: string) => t(`export.mov.${key}`);
  const movCols: XCol<Movement>[] = [
    { header: mov("source"), width: 11, value: (m) => m.source },
    { header: mov("type"), width: 15, value: (m) => m.type },
    { header: mov("date"), width: 12, kind: "date", value: (m) => isoToDate(m.date) },
    { header: mov("product"), width: 16, value: (m) => m.product },
    { header: mov("productKey"), width: 18, value: (m) => m.productKey },
    { header: mov("category"), width: 10, value: (m) => m.category },
    {
      header: mov("reclaimed"),
      width: 9,
      value: (m) => (m.reclaimed ? t("grid.yes") : t("grid.no")),
    },
    { header: mov("company"), width: 24, value: (m) => m.company },
    { header: mov("rep"), width: 8, value: (m) => m.rep },
    { header: mov("market"), width: 10, value: (m) => m.market },
    { header: mov("channel"), width: 13, value: (m) => m.channel || null },
    { header: mov("origin"), width: 9, value: (m) => m.origin },
    { header: mov("incoterm"), width: 9, value: (m) => m.incoterm },
    { header: mov("status"), width: 15, value: (m) => m.status },
    { header: mov("basis"), width: 11, value: (m) => m.basis || null },
    { header: mov("qtyKg"), width: 12, kind: "num3", value: (m) => m.qtyKg },
    { header: mov("price"), width: 10, kind: "num6", value: (m) => m.price },
    { header: mov("amount"), width: 14, kind: "num2", value: (m) => m.amount },
    { header: mov("countedKg"), width: 12, kind: "num3", value: (m) => m.countedKg },
    { header: mov("countedAmount"), width: 14, kind: "num2", value: (m) => m.countedAmount },
    { header: mov("weightedAmount"), width: 14, kind: "num2", value: (m) => m.weightedAmount },
    { header: mov("cost"), width: 12, kind: "num2", value: (m) => m.cost },
    { header: mov("margin"), width: 12, kind: "num2", value: (m) => m.margin },
    { header: mov("tco2eq"), width: 10, kind: "num1", value: (m) => m.tco2eq },
    { header: mov("quotaTco2eq"), width: 12, kind: "num1", value: (m) => m.quotaTco2eq },
    { header: mov("notes"), width: 30, value: (m) => m.notes },
  ];
  addTable(wb, t("export.sheets.movements"), movCols, d.filtered);

  const q = d.quota;
  addTable(
    wb,
    t("export.sheets.quota"),
    [
      {
        header: t("dashboard.month"),
        width: 10,
        value: (m: (typeof q.months)[number]) => f.monthShort(q.year, m.month),
      },
      { header: t("dashboard.tables.actual"), width: 16, kind: "num1", value: (m) => m.actual },
      { header: t("dashboard.tables.forecast"), width: 16, kind: "num1", value: (m) => m.planned },
      {
        header: t("dashboard.tables.cumulative"),
        width: 14,
        kind: "num1",
        value: (m) => m.cumulative,
      },
      {
        header: t("dashboard.tables.remaining"),
        width: 14,
        kind: "num1",
        value: (m) => m.remaining,
      },
      { header: t("dashboard.tables.used"), width: 10, kind: "percent", value: (m) => m.pctUsed },
    ],
    q.months,
  );

  addTable(
    wb,
    t("export.sheets.sales"),
    [
      {
        header: t("dashboard.month"),
        width: 10,
        value: (m: DashboardResult["salesTable"][number]) => f.monthShort(d.chartYear, m.month),
      },
      { header: t("dashboard.tables.countedT"), width: 14, kind: "num1", value: (m) => m.countedT },
      {
        header: t("dashboard.tables.countedKEur"),
        width: 14,
        kind: "num1",
        value: (m) => m.countedKEur,
      },
      {
        header: t("dashboard.tables.marginKEur"),
        width: 14,
        kind: "num1",
        value: (m) => m.marginKEur,
      },
    ],
    d.salesTable,
  );

  addTable(
    wb,
    t("export.sheets.alarms"),
    [
      {
        header: t("dashboard.alarms.position"),
        width: 16,
        value: (a: { position: string; closing: Array<number | null> }) => a.position,
      },
      ...r.rfc.months.map((mk, i) => ({
        header: f.month(mk),
        width: 11,
        kind: "num3" as const,
        value: (a: { closing: Array<number | null> }) => a.closing[i] ?? null,
      })),
    ],
    d.alarms.grid,
  );

  return toBuffer(wb);
}

// ------------------------------------------------------------------ RFC
export async function rfcWorkbook(r: EngineResult, ctx: ExportCtx): Promise<Buffer> {
  const { t, f } = ctx;
  const wb = newWorkbook(ctx, t("rfc.title"));
  const months = r.rfc.months;

  addTable(
    wb,
    t("export.sheets.stock"),
    [
      {
        header: t("rfc.position"),
        width: 18,
        value: (x: (typeof r.rfc.rows)[number]) => x.def.key,
      },
      ...months.map((mk, i) => ({
        header: f.month(mk),
        width: 11,
        kind: "num3" as const,
        value: (x: (typeof r.rfc.rows)[number]) => x.months[i]!.closing,
      })),
      {
        header: t("rfc.firstBreak"),
        width: 14,
        value: (x) => (x.summary.firstBreakMonth ? f.month(x.summary.firstBreakMonth) : null),
      },
      { header: t("rfc.minStock"), width: 14, kind: "num3", value: (x) => x.summary.minStock },
      {
        header: t("rfc.minMonth"),
        width: 14,
        value: (x) => (x.summary.minMonth ? f.month(x.summary.minMonth) : null),
      },
    ],
    r.rfc.rows,
  );

  addTable(
    wb,
    t("export.sheets.wac"),
    [
      {
        header: t("rfc.position"),
        width: 18,
        value: (x: (typeof r.rfc.rows)[number]) => x.def.key,
      },
      ...months.map((mk, i) => ({
        header: f.month(mk),
        width: 11,
        kind: "num2" as const,
        value: (x: (typeof r.rfc.rows)[number]) => x.months[i]!.wac,
      })),
    ],
    r.rfc.rows.filter((x) => !x.def.isTotal),
  );

  type Flat = { position: string; m: MonthFlow };
  const flat: Flat[] = r.rfc.rows
    .filter((x) => !x.def.isTotal)
    .flatMap((x) => x.months.map((m) => ({ position: x.def.key, m })));
  const rows = (k: string) => t(`rfc.rows.${k}`);
  addTable(
    wb,
    t("export.sheets.detail"),
    [
      { header: t("rfc.position"), width: 18, value: (x: Flat) => x.position },
      { header: t("dashboard.month"), width: 10, value: (x) => f.month(x.m.monthKey) },
      { header: rows("opening"), width: 12, kind: "num3", value: (x) => x.m.opening },
      {
        header: rows("purchasesConfirmed"),
        width: 14,
        kind: "num3",
        value: (x) => x.m.purchasesConfirmed,
      },
      {
        header: rows("purchasesForecast"),
        width: 14,
        kind: "num3",
        value: (x) => x.m.purchasesForecast,
      },
      { header: rows("adjustmentsIn"), width: 12, kind: "num3", value: (x) => x.m.adjustmentsIn },
      { header: rows("salesConfirmed"), width: 14, kind: "num3", value: (x) => x.m.salesConfirmed },
      { header: rows("salesForecast"), width: 14, kind: "num3", value: (x) => x.m.salesForecast },
      { header: rows("adjustmentsOut"), width: 12, kind: "num3", value: (x) => x.m.adjustmentsOut },
      { header: rows("reclaimedSales"), width: 14, kind: "num3", value: (x) => x.m.reclaimedSales },
      { header: rows("closing"), width: 12, kind: "num3", value: (x) => x.m.closing },
      { header: rows("wac"), width: 10, kind: "num2", value: (x) => x.m.wac },
      { header: rows("stockValue"), width: 12, kind: "num2", value: (x) => x.m.stockValue },
      { header: rows("status"), width: 22, value: (x) => t(`rfc.statuses.${x.m.status}`) },
    ],
    flat,
  );
  return toBuffer(wb);
}

// ------------------------------------------------------------------ Calendars
export async function purchaseForecastWorkbook(
  res: PurchaseForecastResult,
  year: number,
  filters: Filters,
  ctx: ExportCtx,
): Promise<Buffer> {
  const { t } = ctx;
  const wb = newWorkbook(ctx, t("forecast.purchaseTitle"));
  type Row = { label: string; months: number[]; total: number; group?: string; extra?: number };

  const origin: Row[] = (["EU", "CN", "Total"] as const).map((k) => ({
    label: k === "Total" ? t("forecast.total") : k,
    months: res.byOrigin[k].months,
    total: res.byOrigin[k].total,
  }));
  addTable(
    wb,
    t("export.sheets.byOrigin"),
    [
      { header: t("forecast.origin"), width: 16, value: (x: Row) => x.label },
      ...monthCols<Row>(ctx, year, (x) => x.months, "num1"),
      { header: t("forecast.total"), width: 14, kind: "num1", value: (x) => x.total },
    ],
    origin,
  );

  const q = res.cnQuotaView;
  const qRows: Row[] = [
    {
      label: t("forecast.quota.tco2eq"),
      months: q.map((m) => m.tco2eq),
      total: q.reduce((a, m) => a + m.tco2eq, 0),
    },
    {
      label: t("forecast.quota.cumulative"),
      months: q.map((m) => m.cumulative),
      total: q[11]?.cumulative ?? 0,
    },
  ];
  addTable(
    wb,
    t("export.sheets.cnQuota"),
    [
      { header: t("forecast.quota.row"), width: 18, value: (x: Row) => x.label },
      ...monthCols<Row>(ctx, year, (x) => x.months, "num1"),
      { header: t("forecast.year"), width: 14, kind: "num1", value: (x) => x.total },
    ],
    qRows,
  );

  addTable(
    wb,
    t("export.sheets.byProduct"),
    [
      { header: t("forecast.f.category"), width: 11, value: (x: Row) => x.group },
      { header: t("forecast.f.product"), width: 18, value: (x) => x.label },
      ...monthCols<Row>(ctx, year, (x) => x.months, "num1"),
      { header: t("forecast.totalKg"), width: 14, kind: "num1", value: (x) => x.total },
      { header: "tCO2eq", width: 12, kind: "num1", value: (x) => x.extra },
    ],
    res.calendar.map((c) => ({
      label: c.label,
      group: c.category,
      months: c.months,
      total: c.total,
      extra: c.tco2eq,
    })),
  );

  addKeyValues(
    wb,
    t("export.sheets.filters"),
    t("forecast.purchaseTitle"),
    meta(ctx, filters),
    [],
    {
      label: t("export.indicator"),
      value: t("export.value"),
      unit: t("export.unit"),
    },
  );
  return toBuffer(wb);
}

export async function salesForecastWorkbook(
  res: SalesForecastResult,
  year: number,
  filters: Filters,
  ctx: ExportCtx,
): Promise<Buffer> {
  const { t } = ctx;
  const wb = newWorkbook(ctx, t("forecast.salesTitle"));
  type Row = { label: string; months: number[]; total: number; group?: string };
  const lbl = (k: "Distribution" | "Integration" | "Total" | "Reclaimed") =>
    k === "Total" ? t("forecast.total") : k === "Reclaimed" ? t("forecast.ofWhichReclaimed") : k;
  addTable(
    wb,
    t("export.sheets.byChannel"),
    [
      { header: t("forecast.channel"), width: 22, value: (x: Row) => x.label },
      ...monthCols<Row>(ctx, year, (x) => x.months, "num1"),
      { header: t("forecast.total"), width: 14, kind: "num1", value: (x) => x.total },
    ],
    (["Distribution", "Integration", "Total", "Reclaimed"] as const).map((k) => ({
      label: lbl(k),
      months: res.byChannel[k].months,
      total: res.byChannel[k].total,
    })),
  );

  addTable(
    wb,
    t("export.sheets.byProduct"),
    [
      { header: t("forecast.f.category"), width: 11, value: (x: Row) => x.group },
      { header: t("forecast.productKey"), width: 20, value: (x) => x.label },
      ...monthCols<Row>(ctx, year, (x) => x.months, "num1"),
      { header: t("forecast.totalKg"), width: 14, kind: "num1", value: (x) => x.total },
    ],
    res.calendar.map((c) => ({
      label: c.label,
      group: c.category,
      months: c.months,
      total: c.total,
    })),
  );

  addKeyValues(wb, t("export.sheets.filters"), t("forecast.salesTitle"), meta(ctx, filters), [], {
    label: t("export.indicator"),
    value: t("export.value"),
    unit: t("export.unit"),
  });
  return toBuffer(wb);
}
