import { describe, expect, it } from "vitest";
import { offerPdf } from "@/lib/export/pdf/quote-pdf";
import { buildOffer, offerCtx, offerFileName, offerWorkbook } from "@/lib/export/quote-doc";
import { exportCtx, pdfPages, readWorkbook, rowValues } from "./export-helpers";
import { product } from "./helpers";

const PRODUCTS = new Map(
  [
    product("R-410A", {
      gwp: 2088,
      safetyClass: "A1",
      tradeName: "Genetron AZ-20",
      recipe: { "R-410A": 1 },
    }),
    product("R-290", { gwp: 3, safetyClass: "A3", category: "HC", recipe: {} }),
  ].map((p) => [p.name, p]),
);
const FORMATS = [
  { code: "CYL12", labelEs: "12L", labelEn: "12L", depositEur: 50 },
  { code: "CYL61", labelEs: "61L", labelEn: "61L", depositEur: 130 },
  { code: "BOTTLE_H", labelEs: "Botellón horizontal", labelEn: "Horizontal Drum", depositEur: 0 },
];
// R-410A charges fee and IGF; R-290 (GWP 3) charges nothing
const LINES = [
  {
    product: "R-410A",
    formatCode: "CYL12",
    packages: 8,
    kgPerPackage: 10,
    gasPrice: 30,
    fee: 6.264,
    igf: 31.32,
  },
  {
    product: "R-410A",
    formatCode: "CYL61",
    packages: 2,
    kgPerPackage: 50,
    gasPrice: 29,
    fee: 6.264,
    igf: null,
  },
  {
    product: "R-290",
    formatCode: "CYL12",
    packages: 4,
    kgPerPackage: 5,
    gasPrice: 5,
    fee: null,
    igf: null,
  },
];
const head = (language: "es" | "en", freightEur = 0) => ({
  number: null,
  language,
  customer: "ACME Ltd",
  country: "ES",
  incoterm: language === "es" ? "EXW" : "DAP",
  place: language === "es" ? "Avinyó" : "Milano",
  expectedDate: "2027-03-01",
  notes: "Entrega parcial",
  freightEur,
  igfPerTonne: 15,
  terms: "1. Payment 60 days.\n2. Prices valid 15 days.",
});

describe("customer offer document (DOMAIN_RULES §12)", () => {
  const es = buildOffer(head("es"), LINES, PRODUCTS, FORMATS);

  it("lines: packages × kg per package, gas price, fee and IGF only where charged", () => {
    expect(es.lines[0]).toMatchObject({
      format: "12L",
      packages: 8,
      kgPerPackage: 10,
      qty: 80,
      gasPrice: 30,
      fee: 6.264,
      igf: 31.32,
    });
    expect(es.lines[2]).toMatchObject({ fee: null, igf: null, safetyClass: "A3" });
    expect(es.showFee).toBe(true);
    expect(es.showIgf).toBe(true);
  });

  it("deposit per package type over all the lines; no deposit for drums", () => {
    expect(es.deposits).toEqual([
      { format: "12L", packages: 12, unitEur: 50, amount: 600 },
      { format: "61L", packages: 2, unitEur: 130, amount: 260 },
    ]);
    const drum = buildOffer(
      head("es"),
      [{ ...LINES[0]!, formatCode: "BOTTLE_H" }],
      PRODUCTS,
      FORMATS,
    );
    expect(drum.deposits).toEqual([]);
  });

  it("no fee or IGF column when no line charges them", () => {
    const doc = buildOffer(head("es"), [LINES[2]!], PRODUCTS, FORMATS);
    expect(doc.showFee).toBe(false);
    expect(doc.showIgf).toBe(false);
  });

  it("file name of a confirmed offer uses its number", () => {
    const doc = buildOffer({ ...head("en"), number: "Q-2027-0001" }, LINES, PRODUCTS, FORMATS);
    expect(offerFileName(doc, "20261217-1000", "pdf")).toBe("Q-2027-0001-20261217-1000.pdf");
  });

  it("Excel in Spanish: gas price, fee and IGF columns, deposit and freight; no amounts", async () => {
    const base = exportCtx("es");
    const ctx = offerCtx(es, base, base.t);
    const wb = await readWorkbook(await offerWorkbook(es, ctx));
    const ws = wb.worksheets[0]!;
    const header = rowValues(ws, 1).join("|");
    expect(header).toContain("Precio gas EXW (€/kg)");
    expect(header).toContain("Tasa UE (€/kg)");
    expect(header).toContain("IGF (€/kg)");
    expect(header).toContain("Nº de envases");
    expect(header).not.toMatch(/coste|margen|beneficio|importe|total/i);
    expect(rowValues(ws, 2).slice(4, 9)).toEqual([8, 10, 30, 6.264, 31.32]);
    const all = ws.getSheetValues().flat().join("|");
    expect(all).toContain("12L: 12 × 50 € = 600 €");
    expect(all).toContain("61L: 2 × 130 € = 260 €");
    expect(all).toContain("Portes|Incluidos");
    expect(all).toContain("IGF: Impuesto sobre los Gases Fluorados");
    // general terms last, one row per line of the text
    expect(all).toContain(
      "Condiciones generales de venta|1. Payment 60 days.|2. Prices valid 15 days.",
    );
  });

  it("PDF in English: DAP terms, packages, charged items, deposit and freight; no total", async () => {
    const doc = buildOffer(head("en", 30), LINES, PRODUCTS, FORMATS);
    const base = exportCtx("en");
    const text = (await pdfPages(await offerPdf(doc, offerCtx(doc, base, base.t)))).join("\n");
    for (const s of [
      "Quotation",
      "Draft",
      "DAP Milano",
      "ACME Ltd",
      "R-410A (Genetron AZ-20)",
      "Gas price DAP",
      "EU Quota Fee",
      "IGF",
      "8 × 10 kg",
      "6.26",
      "31.32",
      "12L: 12 × 50 € = 600 €",
      "Freight",
      "30 €",
      "1 March 2027",
      "ISO 817 / ASHRAE 34",
      "Safety",
      "General terms and conditions of sale",
      "1. Payment 60 days.",
      "2. Prices valid 15 days.",
    ])
      expect(text).toContain(s);
    expect(text).not.toMatch(/Total|Amount/);
    // no terms: no heading either
    const bare = buildOffer({ ...head("en"), terms: "  " }, LINES, PRODUCTS, FORMATS);
    const bareText = (await pdfPages(await offerPdf(bare, offerCtx(bare, base, base.t)))).join(
      "\n",
    );
    expect(bareText).not.toContain("General terms");
  });
});
