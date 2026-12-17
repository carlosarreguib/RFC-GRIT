import { quotaFeeKg, type Product } from "@/engine";
import { makeFmt } from "@/lib/view/format";
import { addTable, isoToDate, newWorkbook, toBuffer } from "./xlsx";
import type { ExportCtx, Tr } from "./context";

/**
 * Customer offer (the Excel's "Customer ENG / ESP" sheets): only what the customer sees – product,
 * packaging, kg, price, EU quota fee and total. Never costs or margins.
 */
export interface OfferLine {
  product: string;
  tradeName: string | null;
  format: string | null;
  qty: number;
  basePrice: number;
  /** fee charged per kg (0 when it is not passed on) */
  fee: number;
  priceKg: number;
  total: number;
}

export interface OfferDoc {
  /** null = draft (not confirmed) */
  number: string | null;
  language: "es" | "en";
  customer: string;
  country: string | null;
  incoterm: string | null;
  place: string | null;
  expectedDate: string;
  notes: string | null;
  lines: OfferLine[];
  total: number;
  totalKg: number;
}

export interface OfferLineInput {
  product: string;
  formatCode: string | null;
  qty: number;
  basePrice: number;
  passFee: boolean;
}

/** Builds the offer from line inputs; the fee is always recomputed from the product's GWP. */
export function buildOffer(
  head: Omit<OfferDoc, "lines" | "total" | "totalKg">,
  lines: OfferLineInput[],
  products: Map<string, Product>,
  formats: Array<{ code: string; labelEs: string; labelEn: string }>,
  feePerTonne: number,
  /** fee per kg stored with a confirmed offer (keeps the document as it was sent) */
  storedFee?: Array<number | null>,
): OfferDoc {
  const fmtLabel = new Map(
    formats.map((f) => [f.code, head.language === "en" ? f.labelEn : f.labelEs]),
  );
  const out = lines.map((l, i): OfferLine => {
    const p = products.get(l.product);
    const feeKg = storedFee?.[i] ?? (p ? quotaFeeKg(p, { feePerTonne }) : 0);
    const fee = l.passFee ? feeKg : 0;
    const priceKg = l.basePrice + fee;
    return {
      product: l.product,
      tradeName: p?.tradeName ?? null,
      format: l.formatCode ? (fmtLabel.get(l.formatCode) ?? l.formatCode) : null,
      qty: l.qty,
      basePrice: l.basePrice,
      fee,
      priceKg,
      total: l.qty * priceKg,
    };
  });
  return {
    ...head,
    lines: out,
    total: out.reduce((a, l) => a + l.total, 0),
    totalKg: out.reduce((a, l) => a + l.qty, 0),
  };
}

/** Export context in the OFFER's language (not the user's interface language). */
export const offerCtx = (doc: OfferDoc, base: ExportCtx, t: Tr): ExportCtx => ({
  ...base,
  locale: doc.language,
  t,
  f: makeFmt(doc.language),
});

/** `YYYY-MM-DD` (or a Date, in the business time zone) → "17 de diciembre de 2026" / "17 December 2026" */
export function longDate(v: string | Date, locale: "es" | "en"): string {
  const d =
    typeof v === "string"
      ? new Date(Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10)))
      : v;
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "es-ES", {
    timeZone: typeof v === "string" ? "UTC" : "Europe/Madrid",
    dateStyle: "long",
  }).format(d);
}

/** "EXW Avinyó" / "DAP Milano" */
export const incotermText = (doc: OfferDoc) =>
  [doc.incoterm, doc.place].filter(Boolean).join(" ") || "—";

export function offerFileName(doc: OfferDoc, stamp: string, ext: string) {
  return `${doc.number ?? (doc.language === "en" ? "quotation-draft" : "oferta-borrador")}-${stamp}.${ext}`;
}

export async function offerWorkbook(doc: OfferDoc, ctx: ExportCtx): Promise<Buffer> {
  const t = (k: string) => ctx.t(`quotes.doc.${k}`, { incoterm: incotermText(doc) });
  const wb = newWorkbook(ctx, t("title"));
  const ws = addTable(
    wb,
    t("title"),
    [
      { header: t("product"), width: 26, value: (l: OfferLine) => l.product },
      { header: t("tradeName"), width: 18, value: (l: OfferLine) => l.tradeName },
      { header: t("format"), width: 24, value: (l: OfferLine) => l.format },
      { header: t("qty"), width: 14, kind: "num1", value: (l: OfferLine) => l.qty },
      { header: t("price"), width: 14, kind: "num2", value: (l: OfferLine) => l.basePrice },
      { header: t("fee"), width: 14, kind: "num2", value: (l: OfferLine) => l.fee },
      { header: t("priceTotal"), width: 16, kind: "num2", value: (l: OfferLine) => l.priceKg },
      { header: t("amount"), width: 16, kind: "num2", value: (l: OfferLine) => l.total },
    ],
    doc.lines,
  );
  const total = ws.addRow([t("total"), null, null, doc.totalKg, null, null, null, doc.total]);
  total.font = { bold: true };
  total.getCell(4).numFmt = "#,##0.0";
  total.getCell(8).numFmt = "#,##0.00";
  ws.addRow([]);
  const meta: Array<[string, string | Date | null]> = [
    [t("number"), doc.number ?? t("draft")],
    [t("customer"), doc.customer],
    [t("incoterm"), incotermText(doc)],
    [t("expectedDate"), isoToDate(doc.expectedDate)],
    [t("currency"), "EUR"],
  ];
  if (doc.notes) meta.push([t("notes"), doc.notes]);
  for (const [k, v] of meta) {
    const row = ws.addRow([k, v]);
    row.getCell(1).font = { bold: true };
    if (v instanceof Date) row.getCell(2).numFmt = "dd/mm/yyyy";
  }
  ws.addRow([t("feeNote")]);
  return toBuffer(wb);
}
