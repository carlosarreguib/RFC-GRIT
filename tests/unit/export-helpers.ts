import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { extractText, getDocumentProxy } from "unpdf";
import { makeExportCtx, type ExportCtx, type Tr } from "@/lib/export/context";

/** Translator backed by the real message files (so missing keys show up as a failure). */
export function translator(locale: "es" | "en"): Tr {
  const messages = JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`, "utf8")) as Record<
    string,
    unknown
  >;
  return (key, values) => {
    let node: unknown = messages;
    for (const part of key.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
    if (typeof node !== "string") throw new Error(`Missing message: ${key} (${locale})`);
    return node.replace(/\{(\w+)\}/g, (_, k: string) => String(values?.[k] ?? `{${k}}`));
  };
}

/** Fixed clock so the headers are deterministic: 14 Dec 2026, 10:30 Madrid. */
export const NOW = new Date("2026-12-14T09:30:00Z");

export const exportCtx = (locale: "es" | "en" = "es"): ExportCtx =>
  makeExportCtx(locale, translator(locale), "Test User", NOW);

export async function readWorkbook(buf: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as never);
  return wb;
}

/** All the text of a PDF, page by page. */
export async function pdfPages(buf: Buffer): Promise<string[]> {
  const doc = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(doc, { mergePages: false });
  return text;
}

/** Cell values of a row as plain JS (formula/rich text resolved). */
export const rowValues = (ws: ExcelJS.Worksheet, n: number) =>
  (ws.getRow(n).values as unknown[]).slice(1);
