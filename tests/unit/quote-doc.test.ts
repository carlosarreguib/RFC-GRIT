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
  { code: "BOTTLE_H", labelEs: "Botellón horizontal", labelEn: "Horizontal bottle" },
  { code: "ISO_HALF", labelEs: "Half ISO tank", labelEn: "Half ISO tank" },
];
const LINES = [
  { product: "R-410A", formatCode: "BOTTLE_H", qty: 2080, price: 36.264 },
  { product: "R-290", formatCode: null, qty: 100, price: 5 },
];
const head = (language: "es" | "en") => ({
  number: null,
  language,
  customer: "ACME Ltd",
  country: "ES",
  incoterm: language === "es" ? "EXW" : "DAP",
  place: language === "es" ? "Avinyó" : "Milano",
  expectedDate: "2027-03-01",
  notes: "Entrega parcial",
});

describe("customer offer document (DOMAIN_RULES §12)", () => {
  const es = buildOffer(head("es"), LINES, PRODUCTS, FORMATS);

  it("the typed price is the price (fee included); totals over the lines", () => {
    expect(es.lines[0]!.price).toBeCloseTo(36.264, 9);
    expect(es.lines[0]!.format).toBe("Botellón horizontal");
    expect(es.total).toBeCloseTo(2080 * 36.264 + 500, 6);
    expect(es.totalKg).toBe(2180);
  });

  it("file name of a confirmed offer uses its number", () => {
    const doc = buildOffer({ ...head("en"), number: "Q-2027-0001" }, LINES, PRODUCTS, FORMATS);
    expect(offerFileName(doc, "20261217-1000", "pdf")).toBe("Q-2027-0001-20261217-1000.pdf");
  });

  it("Excel in Spanish: EXW Avinyó columns, no cost or margin", async () => {
    const base = exportCtx("es");
    const ctx = offerCtx(es, base, base.t);
    const wb = await readWorkbook(await offerWorkbook(es, ctx));
    const ws = wb.worksheets[0]!;
    const header = rowValues(ws, 1).join("|");
    expect(header).toContain("Precio EXW (€/kg)");
    expect(header).not.toContain("Avinyó (€/kg)");
    expect(header).not.toMatch(/coste|margen|beneficio/i);
    expect(rowValues(ws, 2)[5]).toBeCloseTo(36.264, 9);
    expect(rowValues(ws, 4)[6]).toBeCloseTo(es.total, 6);
  });

  it("PDF in English: DAP terms, trade name and the total", async () => {
    const doc = buildOffer(head("en"), LINES, PRODUCTS, FORMATS);
    const base = exportCtx("en");
    const text = (await pdfPages(await offerPdf(doc, offerCtx(doc, base, base.t)))).join("\n");
    for (const s of [
      "Quotation",
      "Draft",
      "DAP Milano",
      "ACME Ltd",
      "R-410A (Genetron AZ-20)",
      "Price DAP",
      "DAP Milano",
      "The price includes the EU Quota Fee",
      "1 March 2027",
      "ISO 817 / ASHRAE 34",
      "Safety",
    ])
      expect(text).toContain(s);
    expect(text).toContain("75,929 €");
  });
});
