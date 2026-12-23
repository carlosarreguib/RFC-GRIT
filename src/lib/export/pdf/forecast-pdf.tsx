import { renderToBuffer, Text } from "@react-pdf/renderer";
import type { PurchaseForecastResult, SalesForecastResult } from "@/engine";
import type { ExportCtx } from "../context";
import type { FilterList } from "../filters-text";
import {
  PDF,
  PdfTable,
  ReportDocument,
  ReportPage,
  ROWS_PER_PAGE,
  styles,
  type PdfCell,
  type PdfColumn,
  type PdfRow,
} from "./base";

/** Decimals of the kg in the PDF tables (the screen and the Excel keep theirs). */
const KG_DEC = 0;

interface Row {
  label: string;
  group?: string;
  months: number[];
  total: number;
  extra?: number;
  strong?: boolean;
}

/** Calendar columns: the current month is flagged in red, future months are shaded (forecast). */
function calendarColumns(
  ctx: ExportCtx,
  year: number,
  currentMonth: string,
  lead: PdfColumn[],
  tail: PdfColumn[],
): { cols: PdfColumn[]; phase: (m: number) => -1 | 0 | 1 } {
  const cy = Number(currentMonth.slice(0, 4));
  const cm = Number(currentMonth.slice(5, 7));
  const phase = (m: number): -1 | 0 | 1 =>
    year < cy ? -1 : year > cy ? 1 : m < cm ? -1 : m === cm ? 0 : 1;
  const months = Array.from({ length: 12 }, (_, i): PdfColumn => {
    const p = phase(i + 1);
    return {
      header: ctx.f.monthShort(year, i + 1),
      w: 1,
      align: "right",
      headBg: p === 0 ? "#fee2e2" : p === 1 ? PDF.future : undefined,
      headColor: p === 0 ? PDF.current : undefined,
    };
  });
  return { cols: [...lead, ...months, ...tail], phase };
}

function toCells(
  ctx: ExportCtx,
  r: Row,
  phase: (m: number) => -1 | 0 | 1,
  lead: string[],
  tail: string[],
  dec: number | undefined,
) {
  const n = (v: number) => (dec === undefined ? ctx.f.nMax(v, 1) : ctx.f.n(v, dec));
  return [
    ...lead.map((text): PdfCell => ({ text, bold: r.strong })),
    ...r.months.map((v, i): PdfCell => {
      const p = phase(i + 1);
      return {
        text: n(v),
        muted: v === 0,
        bg: p === 1 ? PDF.future : undefined,
        borderColor: p === 0 ? PDF.current : undefined,
        bold: r.strong,
      };
    }),
    { text: n(r.total), bold: true },
    ...tail.map((text): PdfCell => ({ text })),
  ];
}

/**
 * Pages of a calendar table: rows grouped by category, a band opens each category and is
 * repeated at the top of a page that continues one.
 */
function groupedPages(rows: Row[], cells: (r: Row) => PdfCell[]): PdfRow[][] {
  const pages: PdfRow[][] = [];
  let page: PdfRow[] = [];
  let last: string | undefined;
  for (const r of rows) {
    const opens = r.group !== last;
    if (page.length > 0 && page.length + (opens ? 2 : 1) > ROWS_PER_PAGE) {
      pages.push(page);
      page = [];
    }
    if (opens || page.length === 0) page.push({ group: r.group ?? "" });
    page.push(cells(r));
    last = r.group;
  }
  pages.push(page);
  return pages;
}

const filtersLine = (ctx: ExportCtx, list: FilterList) =>
  `${ctx.t("export.filters")}: ${list.length ? list.map(([k, v]) => `${k} = ${v}`).join(" · ") : ctx.t("export.noFilters")}`;

export async function purchaseForecastPdf(
  res: PurchaseForecastResult,
  year: number,
  currentMonth: string,
  filters: FilterList,
  ctx: ExportCtx,
): Promise<Buffer> {
  const { t, f } = ctx;
  const title = t("forecast.purchaseTitle");

  const origin: Row[] = (["EU", "CN", "Total"] as const).map((k) => ({
    label: k === "Total" ? t("forecast.total") : k,
    months: res.byOrigin[k].months,
    total: res.byOrigin[k].total,
    strong: k === "Total",
  }));
  const o = calendarColumns(
    ctx,
    year,
    currentMonth,
    [{ header: t("forecast.origin"), w: 1.6 }],
    [{ header: t("forecast.total"), w: 1.4, align: "right" }],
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
  const qc = calendarColumns(
    ctx,
    year,
    currentMonth,
    [{ header: t("forecast.quota.row"), w: 1.6 }],
    [{ header: t("forecast.year"), w: 1.4, align: "right" }],
  );

  const annual = res.cnQuota.annualQuota;
  const calRows: Row[] = res.calendar.map((c) => ({
    label: c.label,
    group: c.category,
    months: c.months,
    total: c.total,
    extra: c.tco2eq,
  }));
  const cc = calendarColumns(
    ctx,
    year,
    currentMonth,
    [{ header: t("forecast.f.product"), w: 1.6 }],
    [
      { header: t("forecast.totalKg"), w: 1.3, align: "right" },
      { header: "tCO2eq", w: 1.3, align: "right" },
    ],
  );

  const doc = (
    <ReportDocument title={`${t("app.name")} - ${title}`} author={ctx.user}>
      <ReportPage ctx={ctx} title={title}>
        <Text style={styles.h1}>
          {title} {year}
        </Text>
        <Text style={styles.sub}>{filtersLine(ctx, filters)}</Text>
        <Text style={styles.h2}>{t("forecast.byOrigin")}</Text>
        <PdfTable
          columns={o.cols}
          rows={origin.map((r) => toCells(ctx, r, o.phase, [r.label], [], KG_DEC))}
        />
        <Text style={{ fontSize: 6.5, color: PDF.muted, marginTop: 2 }}>
          {t("forecast.zeNote")}
        </Text>
        <Text style={styles.h2}>{t("forecast.quota.title", { year })}</Text>
        <PdfTable
          columns={qc.cols}
          rows={qRows.map((r) => toCells(ctx, r, qc.phase, [r.label], [], 0))}
        />
        <Text style={{ fontSize: 6.5, color: PDF.muted, marginTop: 2 }}>
          {annual === null
            ? t("forecast.quota.none")
            : t("forecast.quota.annual", { value: f.n(annual, 0) })}
        </Text>
      </ReportPage>
      {groupedPages(calRows, (r) =>
        toCells(ctx, r, cc.phase, [r.label], [f.n(r.extra ?? 0, 0)], KG_DEC),
      ).map((rows, i) => (
        <ReportPage key={i} ctx={ctx} title={title}>
          <Text style={styles.h2}>{t("forecast.byProduct")}</Text>
          <PdfTable columns={cc.cols} rows={rows} />
        </ReportPage>
      ))}
    </ReportDocument>
  );
  return renderToBuffer(doc);
}

export async function salesForecastPdf(
  res: SalesForecastResult,
  year: number,
  currentMonth: string,
  filters: FilterList,
  ctx: ExportCtx,
): Promise<Buffer> {
  const { t } = ctx;
  const title = t("forecast.salesTitle");
  const lbl = (k: "Distribution" | "Integration" | "Total" | "Reclaimed") =>
    k === "Total" ? t("forecast.total") : k === "Reclaimed" ? t("forecast.ofWhichReclaimed") : k;
  const channel: Row[] = (["Distribution", "Integration", "Total", "Reclaimed"] as const).map(
    (k) => ({
      label: lbl(k),
      months: res.byChannel[k].months,
      total: res.byChannel[k].total,
      strong: k === "Total",
    }),
  );
  const ch = calendarColumns(
    ctx,
    year,
    currentMonth,
    [{ header: t("forecast.channel"), w: 1.8 }],
    [{ header: t("forecast.total"), w: 1.4, align: "right" }],
  );

  const calRows: Row[] = res.calendar.map((c) => ({
    label: c.label,
    group: c.category,
    months: c.months,
    total: c.total,
  }));
  const cc = calendarColumns(
    ctx,
    year,
    currentMonth,
    [{ header: t("forecast.productKey"), w: 1.8 }],
    [{ header: t("forecast.totalKg"), w: 1.4, align: "right" }],
  );

  const doc = (
    <ReportDocument title={`${t("app.name")} - ${title}`} author={ctx.user}>
      <ReportPage ctx={ctx} title={title}>
        <Text style={styles.h1}>
          {title} {year}
        </Text>
        <Text style={styles.sub}>{filtersLine(ctx, filters)}</Text>
        <Text style={styles.h2}>{t("forecast.byChannel")}</Text>
        <PdfTable
          columns={ch.cols}
          rows={channel.map((r) => toCells(ctx, r, ch.phase, [r.label], [], KG_DEC))}
        />
      </ReportPage>
      {groupedPages(calRows, (r) => toCells(ctx, r, cc.phase, [r.label], [], KG_DEC)).map(
        (rows, i) => (
          <ReportPage key={i} ctx={ctx} title={title}>
            <Text style={styles.h2}>{t("forecast.byProductKey")}</Text>
            <PdfTable columns={cc.cols} rows={rows} />
          </ReportPage>
        ),
      )}
    </ReportDocument>
  );
  return renderToBuffer(doc);
}
