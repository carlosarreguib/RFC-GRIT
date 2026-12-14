import ExcelJS from "exceljs";
import type { ExportCtx } from "./context";

export type XKind =
  "text" | "int" | "num1" | "num2" | "num3" | "num6" | "percent" | "date" | "month";

export interface XCol<R> {
  header: string;
  width?: number;
  kind?: XKind;
  value: (row: R) => string | number | boolean | Date | null | undefined;
}

/** Excel number formats (locale independent: Excel shows them with the reader's separators). */
const FORMAT: Partial<Record<XKind, string>> = {
  int: "#,##0",
  num1: "#,##0.0",
  num2: "#,##0.00",
  num3: "#,##0.000",
  num6: "#,##0.######",
  percent: "0.0%",
  date: "dd/mm/yyyy",
  month: "mmm yy",
};

/** `YYYY-MM-DD` → a Date at UTC midnight (Excel stores dates without time zone). */
export function isoToDate(iso: string | null | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d));
}

export function newWorkbook(ctx: ExportCtx, title: string): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = ctx.user;
  wb.created = new Date();
  wb.title = title;
  wb.subject = ctx.t("app.name");
  return wb;
}

/** Sheet names: max 31 chars, no \ / ? * [ ] : */
export const sheetName = (s: string) => s.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);

/**
 * A data table: bold frozen header, auto-filter, widths and number formats per column.
 * Returns the sheet so callers can add more content.
 */
export function addTable<R>(
  wb: ExcelJS.Workbook,
  name: string,
  cols: XCol<R>[],
  rows: R[],
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName(name), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.header, width: c.width ?? 14 }));
  const header = ws.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: "middle", wrapText: true };
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5F0D6" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FF9CA3AF" } } };
  });
  for (const r of rows) {
    const row = ws.addRow(
      cols.map((c) => {
        const v = c.value(r);
        return v === undefined ? null : v;
      }),
    );
    cols.forEach((c, i) => {
      const fmt = c.kind ? FORMAT[c.kind] : undefined;
      if (fmt) row.getCell(i + 1).numFmt = fmt;
    });
  }
  if (rows.length > 0)
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

/** Title + key/value block at the top of a sheet (used by the report-style sheets). */
export function addKeyValues(
  wb: ExcelJS.Workbook,
  name: string,
  title: string,
  meta: Array<[string, string]>,
  items: Array<{ label: string; value: string | number | null; unit?: string; kind?: XKind }>,
  headers: { label: string; value: string; unit: string },
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName(name));
  ws.columns = [{ width: 42 }, { width: 22 }, { width: 12 }];
  ws.addRow([title]).font = { bold: true, size: 14 };
  for (const [k, v] of meta) ws.addRow([k, v]);
  ws.addRow([]);
  const h = ws.addRow([headers.label, headers.value, headers.unit]);
  h.font = { bold: true };
  h.eachCell(
    (c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5F0D6" } }),
  );
  for (const it of items) {
    const row = ws.addRow([it.label, it.value, it.unit ?? ""]);
    const fmt = it.kind ? FORMAT[it.kind] : undefined;
    if (fmt) row.getCell(2).numFmt = fmt;
  }
  return ws;
}

export async function toBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
