import { renderToBuffer, Text, View } from "@react-pdf/renderer";
import type { EngineResult } from "@/engine";
import { isNegative } from "@/lib/view/format";
import type { ExportCtx } from "../context";
import {
  chunk,
  PDF,
  PdfTable,
  ROWS_PER_PAGE,
  ReportDocument,
  ReportPage,
  styles,
  type PdfCell,
  type PdfColumn,
} from "./base";

/** Decimals of the stock in tonnes in the PDF (the screen and the Excel keep 3). */
const STOCK_DEC = 1;

/** RFC report: stock (t) and WAC (€/kg) by position over the 12 months of the RFC year. */
export async function rfcPdf(r: EngineResult, ctx: ExportCtx): Promise<Buffer> {
  const { t, f } = ctx;
  const months = r.rfc.months;
  const simulated = !!r.input.settings.currentMonthOverride;

  const stockCols: PdfColumn[] = [
    { header: t("rfc.position"), w: 1.8 },
    ...months.map((m) => ({ header: f.month(m), w: 1, align: "right" as const })),
    { header: t("rfc.firstBreak"), w: 1.2, align: "right" },
    { header: t("rfc.minStock"), w: 1.2, align: "right" },
    { header: t("rfc.minMonth"), w: 1.2, align: "right" },
  ];
  const num = (v: number | null, d: number): PdfCell =>
    v === null
      ? { text: "·", muted: true }
      : { text: f.n(v, d), danger: isNegative(v), muted: v === 0 };
  const stockRows = r.rfc.rows.map((row) => {
    const total = row.def.isTotal;
    return [
      { text: row.def.key, bold: total, bg: total ? PDF.band : undefined } as PdfCell,
      ...row.months.map((m) => ({
        ...num(m.closing, STOCK_DEC),
        bg: total ? PDF.band : undefined,
        bold: total,
      })),
      {
        text: row.summary.firstBreakMonth ? f.month(row.summary.firstBreakMonth) : "-",
        bg: total ? PDF.band : undefined,
      },
      { ...num(row.summary.minStock, STOCK_DEC), bg: total ? PDF.band : undefined },
      {
        text: row.summary.minMonth ? f.month(row.summary.minMonth) : "",
        bg: total ? PDF.band : undefined,
      },
    ];
  });

  const wacCols: PdfColumn[] = [
    { header: t("rfc.position"), w: 1.8 },
    ...months.map((m) => ({ header: f.month(m), w: 1, align: "right" as const })),
  ];
  const wacRows = r.rfc.rows
    .filter((x) => !x.def.isTotal)
    .map((row) => [{ text: row.def.key } as PdfCell, ...row.months.map((m) => num(m.wac, 2))]);

  const title = t("rfc.title");
  const doc = (
    <ReportDocument title={`${t("app.name")} - ${title}`} author={ctx.user}>
      {chunk(stockRows, ROWS_PER_PAGE).map((rows, i) => (
        <ReportPage key={`s${i}`} ctx={ctx} title={title}>
          <Text style={styles.h1}>{t("rfc.stockSummary")}</Text>
          <Text style={styles.sub}>
            {t("rfc.currentMonth")}: {f.month(r.currentMonth)}
            {simulated ? ` (${t("rfc.simulated")})` : ""} · {t("rfc.stockHint")}
          </Text>
          <PdfTable columns={stockCols} rows={rows} />
        </ReportPage>
      ))}
      {chunk(wacRows, ROWS_PER_PAGE).map((rows, i) => (
        <ReportPage key={`w${i}`} ctx={ctx} title={title}>
          <Text style={styles.h1}>{t("rfc.wacSummary")}</Text>
          <View style={{ marginTop: 4 }}>
            <PdfTable columns={wacCols} rows={rows} />
          </View>
        </ReportPage>
      ))}
    </ReportDocument>
  );
  return renderToBuffer(doc);
}
