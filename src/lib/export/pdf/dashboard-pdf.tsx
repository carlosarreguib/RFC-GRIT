import { renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { DashboardResult, EngineResult } from "@/engine";
import { isNegative } from "@/lib/view/format";
import { kpiList } from "@/lib/view/kpis";
import type { ExportCtx } from "../context";
import type { FilterList } from "../filters-text";
import {
  PDF,
  PdfTable,
  ReportDocument,
  ReportPage,
  styles,
  type PdfCell,
  type PdfColumn,
} from "./base";
import { BarsPdf, HBarsPdf, LinesPdf } from "./charts";

const HALF = 375;

/** Dashboard report: filters in force, KPIs, charts, stock alarms and the quota / sales tables. */
export async function dashboardPdf(
  r: EngineResult,
  d: DashboardResult,
  filters: FilterList,
  ctx: ExportCtx,
): Promise<Buffer> {
  const { t, f } = ctx;
  const yr = d.chartYear;
  const title = t("dashboard.title");
  const mlabels = Array.from({ length: 12 }, (_, i) => f.monthShort(yr, i + 1));
  const n0 = (v: number) => f.n(Math.round(v), 0);

  const chartTitle = (text: string, sub?: string) => (
    <View style={{ marginBottom: 2 }}>
      <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold" }}>{text}</Text>
      {sub && <Text style={{ fontSize: 7, color: PDF.muted }}>{sub}</Text>}
    </View>
  );

  // ---- page 1: filters + KPIs + checks
  const kpis = kpiList(d.kpis);
  const kpiText = (k: (typeof kpis)[number]) => {
    if (k.value === null) return "-";
    const v =
      k.kind === "int"
        ? f.n(k.value, 0)
        : k.kind === "percent"
          ? f.pct(k.value)
          : k.kind === "num2"
            ? f.n(k.value, 2)
            : f.n(k.value, 1);
    return k.unit ? `${v} ${k.unit}` : v;
  };
  const q = r.quality;

  // ---- charts data
  const salesPurchases = d.salesVsPurchases;
  const quotaActual = d.quota.months.map((_, i) =>
    d.quota.months.slice(0, i + 1).reduce((a, x) => a + x.actual, 0),
  );
  const stock = d.stockProjection;
  const stockLabels = r.rfc.months.map((m) => f.month(m));

  // ---- alarm grid
  const alarmCols: PdfColumn[] = [
    { header: t("dashboard.alarms.position"), w: 1.8 },
    ...r.rfc.months.map((m) => ({ header: f.month(m), w: 1, align: "right" as const })),
  ];
  const alarmRows = d.alarms.grid.map((row) => [
    { text: row.position } as PdfCell,
    ...row.closing.map((v): PdfCell =>
      v === null
        ? { text: "·", muted: true }
        : { text: f.n(v, 3), danger: isNegative(v), muted: v === 0 },
    ),
  ]);
  const breakCols: PdfColumn[] = [
    { header: t("dashboard.alarms.position"), w: 1.4 },
    { header: t("dashboard.alarms.firstBreak"), w: 1, align: "right" },
    { header: t("dashboard.alarms.min"), w: 1, align: "right" },
    { header: t("dashboard.alarms.minMonth"), w: 1, align: "right" },
  ];

  // ---- tables
  const quotaCols: PdfColumn[] = [
    { header: t("dashboard.month"), w: 0.8 },
    { header: t("dashboard.tables.actual"), w: 1.2, align: "right" },
    { header: t("dashboard.tables.forecast"), w: 1.2, align: "right" },
    { header: t("dashboard.tables.cumulative"), w: 1.2, align: "right" },
    { header: t("dashboard.tables.remaining"), w: 1.2, align: "right" },
    { header: t("dashboard.tables.used"), w: 0.9, align: "right" },
  ];
  const quotaRows = [
    ...d.quota.months.map((m) => [
      f.monthShort(yr, m.month),
      f.n(m.actual, 1),
      f.n(m.planned, 1),
      f.n(m.cumulative, 1),
      m.remaining === null ? "" : f.n(m.remaining, 1),
      m.pctUsed === null ? "" : f.pct(m.pctUsed),
    ]),
    [
      { text: t("dashboard.tables.total"), bold: true } as PdfCell,
      {
        text: f.n(
          d.quota.months.reduce((a, m) => a + m.actual, 0),
          1,
        ),
        bold: true,
      } as PdfCell,
      { text: f.n(d.quota.totalPlanned, 1), bold: true } as PdfCell,
      "",
      { text: d.quota.remaining === null ? "" : f.n(d.quota.remaining, 1), bold: true } as PdfCell,
      { text: d.quota.pctUsed === null ? "" : f.pct(d.quota.pctUsed), bold: true } as PdfCell,
    ],
  ];
  const salesCols: PdfColumn[] = [
    { header: t("dashboard.month"), w: 0.8 },
    { header: t("dashboard.tables.countedT"), w: 1, align: "right" },
    { header: t("dashboard.tables.countedKEur"), w: 1.2, align: "right" },
    { header: t("dashboard.tables.marginKEur"), w: 1.2, align: "right" },
  ];
  const sum = (get: (m: DashboardResult["salesTable"][number]) => number) =>
    d.salesTable.reduce((a, m) => a + get(m), 0);
  const salesRows = [
    ...d.salesTable.map((m) => [
      f.monthShort(yr, m.month),
      f.n(m.countedT, 1),
      f.n(m.countedKEur, 1),
      f.n(m.marginKEur, 1),
    ]),
    [
      { text: t("dashboard.tables.total"), bold: true } as PdfCell,
      {
        text: f.n(
          sum((m) => m.countedT),
          1,
        ),
        bold: true,
      } as PdfCell,
      {
        text: f.n(
          sum((m) => m.countedKEur),
          1,
        ),
        bold: true,
      } as PdfCell,
      {
        text: f.n(
          sum((m) => m.marginKEur),
          1,
        ),
        bold: true,
      } as PdfCell,
    ],
  ];

  const doc = (
    <ReportDocument title={`${t("app.name")} - ${title}`} author={ctx.user}>
      <ReportPage ctx={ctx} title={title}>
        <Text style={styles.h1}>{title}</Text>
        <Text style={styles.sub}>
          {t("export.filters")}:{" "}
          {filters.length
            ? filters.map(([k, v]) => `${k} = ${v}`).join(" · ")
            : t("export.noFilters")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
          {kpis.map((k) => (
            <View key={k.id} style={{ width: "25%", paddingRight: 6, paddingBottom: 6 }}>
              <View
                style={{ borderWidth: 0.5, borderColor: PDF.line, borderRadius: 3, padding: 5 }}
              >
                <Text style={{ fontSize: 6.5, color: PDF.muted }}>
                  {t(`dashboard.kpi.${k.label}`)}
                </Text>
                <Text style={{ fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 2 }}>
                  {kpiText(k)}
                </Text>
              </View>
            </View>
          ))}
        </View>
        <Text style={styles.h2}>{t("dashboard.checks.title")}</Text>
        <Text>
          {t("dashboard.checks.purchases")}: {q.purchasesWithMissing.length} ·{" "}
          {t("dashboard.checks.sales")}: {q.salesWithMissing.length} · {t("export.recipesNot100")}:{" "}
          {q.productsRecipeNot100.length}
        </Text>
      </ReportPage>

      <ReportPage ctx={ctx} title={title}>
        <View style={{ flexDirection: "row", gap: 20 }}>
          <View>
            {chartTitle(
              t("dashboard.charts.salesPurchases"),
              t("dashboard.charts.year", { year: yr }),
            )}
            <BarsPdf
              labels={mlabels}
              width={HALF}
              height={210}
              fmt={n0}
              series={[
                {
                  name: t("dashboard.series.sales"),
                  color: PDF.series[0],
                  values: salesPurchases.map((x) => x.salesT),
                },
                {
                  name: t("dashboard.series.purchases"),
                  color: PDF.series[1],
                  values: salesPurchases.map((x) => x.purchasesT),
                },
              ]}
            />
          </View>
          <View>
            {chartTitle(t("dashboard.charts.topCustomers"))}
            <HBarsPdf
              data={d.topCustomers.map((c) => ({ name: c.customer, value: c.kEur }))}
              width={HALF}
              height={210}
              fmt={n0}
            />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 20, marginTop: 16 }}>
          <View>
            {chartTitle(
              t("dashboard.charts.quota"),
              d.quota.annualQuota === null
                ? t("dashboard.charts.noQuota", { year: yr })
                : t("dashboard.charts.year", { year: yr }),
            )}
            <LinesPdf
              labels={mlabels}
              width={HALF}
              height={190}
              fmt={n0}
              reference={
                d.quota.annualQuota === null
                  ? undefined
                  : { y: d.quota.annualQuota, label: t("dashboard.series.annualQuota") }
              }
              series={[
                { name: t("dashboard.series.actual"), color: PDF.series[0], values: quotaActual },
                {
                  name: t("dashboard.series.planned"),
                  color: PDF.series[1],
                  values: d.quota.months.map((m) => m.cumulative),
                },
              ]}
            />
          </View>
          <View>
            {chartTitle(t("dashboard.charts.margin"), t("dashboard.charts.year", { year: yr }))}
            <BarsPdf
              labels={mlabels}
              width={HALF}
              height={190}
              fmt={(v) => f.n(v, 1)}
              series={[
                {
                  name: t("dashboard.kpi.margin"),
                  color: PDF.series[0],
                  values: d.marginByMonth.map((m) => m.kEur),
                },
              ]}
            />
          </View>
        </View>
      </ReportPage>

      <ReportPage ctx={ctx} title={title}>
        {chartTitle(t("dashboard.charts.stock"), t("dashboard.charts.stockHint"))}
        <LinesPdf
          labels={stockLabels}
          width={770}
          height={170}
          fmt={(v) => f.n(v, 1)}
          reference={{ y: 0, label: "0" }}
          series={stock.map((s, i) => ({
            name: s.name,
            color: PDF.series[i % PDF.series.length]!,
            values: s.points.map((p) => p.value),
          }))}
        />
        <Text style={styles.h2}>{t("dashboard.alarms.title")}</Text>
        {d.alarms.breaks.length === 0 ? (
          <Text style={{ color: "#047857" }}>{t("dashboard.alarms.none")}</Text>
        ) : (
          <View style={{ width: 460 }}>
            <PdfTable
              columns={breakCols}
              rows={d.alarms.breaks.map((b) => [
                { text: b.position, bold: true } as PdfCell,
                f.month(b.firstBreakMonth),
                { text: f.n(b.minStock, 3), danger: true } as PdfCell,
                f.month(b.minMonth),
              ])}
            />
          </View>
        )}
      </ReportPage>

      <ReportPage ctx={ctx} title={title}>
        <Text style={styles.h2}>{t("dashboard.alarms.grid")}</Text>
        <PdfTable columns={alarmCols} rows={alarmRows} />
      </ReportPage>

      <ReportPage ctx={ctx} title={title}>
        <View style={{ flexDirection: "row", gap: 20 }}>
          <View style={{ width: 400 }}>
            <Text style={styles.h2}>{t("dashboard.tables.quota", { year: yr })}</Text>
            <PdfTable columns={quotaCols} rows={quotaRows} />
          </View>
          <View style={{ width: 340 }}>
            <Text style={styles.h2}>{t("dashboard.tables.sales", { year: yr })}</Text>
            <PdfTable columns={salesCols} rows={salesRows} />
          </View>
        </View>
      </ReportPage>
    </ReportDocument>
  );
  return renderToBuffer(doc);
}
