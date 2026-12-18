import { packageDeposits, type Product } from "@/engine";
import { makeFmt } from "@/lib/view/format";
import { addTable, isoToDate, newWorkbook, toBuffer } from "./xlsx";
import type { ExportCtx, Tr } from "./context";

/**
 * Customer offer (DOMAIN_RULES §12): only what the customer sees – product, packaging, number of
 * packages, gas price and, when the line charges them, the EU quota fee and the IGF; then the
 * deposit of the packages and the freight. No amounts or totals, never costs or margins.
 */
export interface OfferLine {
  product: string;
  tradeName: string | null;
  /** ASHRAE 34 / ISO 817 safety class (A1, A2L, A2, A3), null when not set */
  safetyClass: string | null;
  format: string | null;
  packages: number;
  kgPerPackage: number;
  /** kg = packages × kg per package */
  qty: number;
  /** gas price per kg (fee and IGF excluded) */
  gasPrice: number;
  /** EU quota fee / IGF per kg charged by this line; null = not charged (not in the offer) */
  fee: number | null;
  igf: number | null;
}

export interface OfferDeposit {
  format: string;
  packages: number;
  unitEur: number;
  amount: number;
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
  /** freight of the whole offer, €; 0 = included */
  freightEur: number;
  /** IGF rate (€/tCO2eq), for the note */
  igfPerTonne: number;
  /** general terms and conditions of sale, printed last in light grey; null/empty = none */
  terms: string | null;
  lines: OfferLine[];
  /** the EU fee / IGF columns appear only when some line charges them */
  showFee: boolean;
  showIgf: boolean;
  deposits: OfferDeposit[];
}

export interface OfferLineInput {
  product: string;
  formatCode: string | null;
  packages: number;
  kgPerPackage: number;
  gasPrice: number;
  /** charged €/kg, null = not charged */
  fee: number | null;
  igf: number | null;
}

export type OfferFormat = { code: string; labelEs: string; labelEn: string; depositEur: number };

/** Builds the offer from the lines to include (fee and IGF already resolved per line). */
export function buildOffer(
  head: Omit<OfferDoc, "lines" | "showFee" | "showIgf" | "deposits">,
  lines: OfferLineInput[],
  products: Map<string, Product>,
  formats: OfferFormat[],
): OfferDoc {
  const label = (code: string) => {
    const f = formats.find((x) => x.code === code);
    return f ? (head.language === "en" ? f.labelEn : f.labelEs) : code;
  };
  const out = lines.map((l): OfferLine => {
    const p = products.get(l.product);
    return {
      product: l.product,
      tradeName: p?.tradeName ?? null,
      safetyClass: p?.safetyClass ?? null,
      format: l.formatCode ? label(l.formatCode) : null,
      packages: l.packages,
      kgPerPackage: l.kgPerPackage,
      qty: l.packages * l.kgPerPackage,
      gasPrice: l.gasPrice,
      fee: l.fee,
      igf: l.igf,
    };
  });
  return {
    ...head,
    lines: out,
    showFee: out.some((l) => l.fee !== null),
    showIgf: out.some((l) => l.igf !== null),
    deposits: packageDeposits(lines, formats).map((d) => ({
      format: label(d.formatCode),
      packages: d.packages,
      unitEur: d.unitEur,
      amount: d.amount,
    })),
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
  const t = (k: string, v: Record<string, string | number> = {}) =>
    ctx.t(`quotes.doc.${k}`, { incoterm: doc.incoterm ?? "", ...v });
  const wb = newWorkbook(ctx, t("title"));
  const ws = addTable(
    wb,
    t("title"),
    [
      { header: t("product"), width: 26, value: (l: OfferLine) => l.product },
      { header: t("tradeName"), width: 18, value: (l: OfferLine) => l.tradeName },
      { header: t("safetyClass"), width: 12, value: (l: OfferLine) => l.safetyClass },
      { header: t("format"), width: 24, value: (l: OfferLine) => l.format },
      { header: t("packages"), width: 12, kind: "int", value: (l: OfferLine) => l.packages },
      {
        header: t("kgPerPackage"),
        width: 12,
        kind: "num1",
        value: (l: OfferLine) => l.kgPerPackage,
      },
      { header: t("gasPrice"), width: 16, kind: "num2", value: (l: OfferLine) => l.gasPrice },
      ...(doc.showFee
        ? [{ header: t("fee"), width: 14, kind: "num2" as const, value: (l: OfferLine) => l.fee }]
        : []),
      ...(doc.showIgf
        ? [{ header: t("igf"), width: 14, kind: "num2" as const, value: (l: OfferLine) => l.igf }]
        : []),
    ],
    doc.lines,
  );
  ws.addRow([]);
  for (const d of doc.deposits) {
    const row = ws.addRow([
      t("deposit"),
      t("depositLine", {
        format: d.format,
        count: d.packages,
        unit: ctx.f.n(d.unitEur, 0),
        amount: ctx.f.n(d.amount, 0),
      }),
    ]);
    row.getCell(1).font = { bold: true };
  }
  const freight = ws.addRow([
    t("freight"),
    doc.freightEur > 0 ? `${ctx.f.n(doc.freightEur, 0)} €` : t("freightIncluded"),
  ]);
  freight.getCell(1).font = { bold: true };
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
  for (const note of offerNotes(doc, ctx)) ws.addRow([note]);
  const terms = doc.terms?.trim();
  if (terms) {
    ws.addRow([]);
    ws.addRow([t("terms")]).getCell(1).font = { bold: true, color: { argb: "FF9CA3AF" } };
    for (const line of terms.split(/\r?\n/))
      ws.addRow([line]).getCell(1).font = { color: { argb: "FF9CA3AF" } };
  }
  return toBuffer(wb);
}

/** Footnotes of the offer: units, and what each charged item is. */
export function offerNotes(doc: OfferDoc, ctx: ExportCtx): string[] {
  const t = (k: string, v: Record<string, string | number> = {}) => ctx.t(`quotes.doc.${k}`, v);
  const notes = [t("unitNote")];
  if (doc.showFee) notes.push(t("feeNote"));
  if (doc.showIgf) notes.push(t("igfNote", { rate: ctx.f.n(doc.igfPerTonne, 0) }));
  if (doc.deposits.length) notes.push(t("depositNote"));
  if (doc.lines.some((l) => l.safetyClass)) notes.push(t("safetyNote"));
  return notes;
}
