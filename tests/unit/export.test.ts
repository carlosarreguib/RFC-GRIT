import { getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { dashboard, purchaseForecast, salesForecast } from "@/engine";
import { purchaseSpecs } from "@/app/(app)/purchases/purchase-specs";
import { saleSpecs } from "@/app/(app)/sales/sale-specs";
import { allWorkbook } from "@/lib/export/all-xlsx";
import { dashboardFilterList } from "@/lib/export/filters-text";
import { gridWorkbook } from "@/lib/export/grid-xlsx";
import { dashboardPdf } from "@/lib/export/pdf/dashboard-pdf";
import { purchaseForecastPdf, salesForecastPdf } from "@/lib/export/pdf/forecast-pdf";
import { CONTENT_W, fitTable, textWidth, type PdfColumn } from "@/lib/export/pdf/base";
import { rfcPdf } from "@/lib/export/pdf/rfc-pdf";
import {
  dashboardWorkbook,
  purchaseForecastWorkbook,
  rfcWorkbook,
  salesForecastWorkbook,
} from "@/lib/export/view-xlsx";
import { purchaseRow, saleRow } from "@/lib/data/grid-rows";
import { opening, purchase, run, sale } from "./helpers";
import { exportCtx, pdfPages, readWorkbook, rowValues } from "./export-helpers";

/** Small but complete scenario: opening stock, purchases (EU/CN), sales, a break and a forecast. */
const r = run(
  {
    purchases: [
      opening("R-134a", 20000, { price: 2 }),
      purchase({ qty: 4000, price: 4, origin: "CN", deliveryDate: "2027-02-10" }),
      purchase({ qty: 1000, status: "Forecast", deliveryDate: "2027-05-10" }),
    ],
    sales: [
      sale({ qty: 3000, price: 10, date: "2027-02-12", customer: "ACME Ltd", notes: "n1" }),
      sale({ qty: 500, price: 9, date: "2027-03-12", market: "EU", reclaimed: true }),
      sale({ qty: 40000, price: 8, date: "2027-04-12", customer: "Big Co" }), // causes a break
    ],
  },
  "2027-03-01",
);
const d = dashboard(
  { movements: r.movements, rfc: r.rfc, settings: r.input.settings, currentMonth: r.currentMonth },
  { year: 2027 },
);

describe("Excel exports", () => {
  it("grid export: translated headers, typed cells, number/date formats, row order kept", async () => {
    const ctx = exportCtx("es");
    const rows = r.sales.map(saleRow);
    const wb = await readWorkbook(
      await gridWorkbook("Ventas", [rows[2]!, rows[0]!], saleSpecs("admin"), ctx),
    );
    const ws = wb.getWorksheet("Ventas")!;
    const headers = rowValues(ws, 1) as string[];
    expect(headers.slice(0, 6)).toEqual([
      "Tipo",
      "Resp.",
      "Fecha",
      "Producto",
      "Recicl.",
      "Cantidad (kg)",
    ]);
    expect(headers).toContain("kg contados");
    expect(ws.rowCount).toBe(3); // header + 2 rows, in the order given
    const qtyCol = headers.indexOf("Cantidad (kg)") + 1;
    expect(ws.getRow(2).getCell(qtyCol).value).toBe(40000);
    expect(ws.getRow(3).getCell(qtyCol).value).toBe(3000);
    expect(ws.getRow(3).getCell(qtyCol).numFmt).toBe("#,##0.000");
    const dateCell = ws.getRow(3).getCell(headers.indexOf("Fecha") + 1);
    expect(dateCell.value).toBeInstanceOf(Date);
    expect((dateCell.value as Date).toISOString().slice(0, 10)).toBe("2027-02-12");
    expect(dateCell.numFmt).toBe("dd/mm/yyyy");
    const countedCol = headers.indexOf("kg contados") + 1;
    expect(ws.getRow(3).getCell(countedCol).value).toBe(3000);
    expect(ws.getRow(3).getCell(headers.indexOf("Importe €") + 1).value).toBe(30000);
    expect(ws.getRow(1).font?.bold).toBe(true);
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(ws.autoFilter).toBeTruthy();
  });

  it("headers follow the language", async () => {
    const wb = await readWorkbook(
      await gridWorkbook(
        "Purchases",
        r.purchases.map(purchaseRow),
        purchaseSpecs("admin"),
        exportCtx("en"),
      ),
    );
    const headers = rowValues(wb.getWorksheet("Purchases")!, 1) as string[];
    expect(headers.slice(0, 4)).toEqual(["Type", "Rep.", "Order", "Delivery"]);
    expect(headers).toContain("Counted kg");
  });

  it("Dashboard workbook: filters, KPIs, movements and tables", async () => {
    const ctx = exportCtx("es");
    const list = dashboardFilterList({ year: 2027, type: "Sale" }, ctx.t);
    const wb = await readWorkbook(await dashboardWorkbook(r, d, list, ctx));
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Resumen",
      "Movimientos",
      "Cuota F-Gas",
      "Ventas y margen",
      "Alarmas de stock",
    ]);
    const sum = wb.getWorksheet("Resumen")!;
    const text = (sum.getRow(3).values as unknown[]).join("|");
    expect(text).toContain("Test User");
    expect(JSON.stringify(sum.getRow(4).values)).toContain("Año: 2027");
    // KPI "Ventas contadas (t)" = 3 500 kg of confirmed sales in 2027 before the forecast month … value in t
    const kpiRow = sum
      .getRows(1, 40)!
      .find((x) => String(x.getCell(1).value) === "Ventas contadas (t)")!;
    expect(kpiRow.getCell(2).value).toBeCloseTo(d.kpis.countedSalesT, 9);
    expect(kpiRow.getCell(2).numFmt).toBe("#,##0.0");
    const mov = wb.getWorksheet("Movimientos")!;
    expect(mov.rowCount).toBe(d.filtered.length + 1);
    const hdr = rowValues(mov, 1) as string[];
    const kg = hdr.indexOf("kg contados") + 1;
    let total = 0;
    mov.eachRow((row, n) => n > 1 && (total += Number(row.getCell(kg).value ?? 0)));
    expect(total).toBeCloseTo(
      d.filtered.reduce((a, m) => a + m.countedKg, 0),
      6,
    );
  });

  it("RFC workbook: stock, WAC and long-format detail match the engine", async () => {
    const wb = await readWorkbook(await rfcWorkbook(r, exportCtx("es")));
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Stock (t)", "WAC (€ por kg)", "Detalle"]);
    const stock = wb.getWorksheet("Stock (t)")!;
    const rowIdx = r.rfc.rows.findIndex((x) => x.def.key === "R-134a EU") + 2;
    expect(rowValues(stock, rowIdx)[0]).toBe("R-134a EU");
    r.rfc.rows[r.rfc.rows.findIndex((x) => x.def.key === "R-134a EU")]!.months.forEach((m, i) => {
      expect(stock.getRow(rowIdx).getCell(i + 2).value).toBeCloseTo(m.closing ?? NaN, 9);
    });
    const detail = wb.getWorksheet("Detalle")!;
    expect(detail.rowCount).toBe(r.rfc.positions.length * 12 + 1);
  });

  it("calendar workbooks keep the filters and the totals", async () => {
    const ctx = exportCtx("es");
    const pf = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2027,
    });
    const wb = await readWorkbook(await purchaseForecastWorkbook(pf, 2027, [["Año", "2027"]], ctx));
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Por origen",
      "Cuota CN",
      "Por producto",
      "Filtros",
    ]);
    const origin = wb.getWorksheet("Por origen")!;
    const total = rowValues(origin, 4);
    expect(total[0]).toBe("Total");
    expect(total[13]).toBe(pf.byOrigin.Total.total);

    const sf = salesForecast(r.movements, { year: 2027 });
    const wb2 = await readWorkbook(await salesForecastWorkbook(sf, 2027, [], ctx));
    expect(rowValues(wb2.getWorksheet("Por canal")!, 4)[13]).toBe(sf.byChannel.Total.total);
  });

  it("full export: every input table in its own sheet, in the Excel input-column order", async () => {
    const wb = await readWorkbook(
      await allWorkbook(
        r,
        {
          companies: [{ name: "ACME Ltd", role: "Customer", market: "ES/PT" }],
          reps: [{ code: "FM", name: null, active: true }],
          incoterms: ["DAP"],
        },
        exportCtx("es"),
      ),
    );
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Settings",
      "Quotas",
      "Statuses",
      "Markets",
      "Reps",
      "Incoterms",
      "Companies",
      "Products",
      "Recipes",
      "Purchases",
      "Sales",
    ]);
    expect(wb.getWorksheet("Purchases")!.rowCount).toBe(r.purchases.length + 1);
    expect(wb.getWorksheet("Sales")!.rowCount).toBe(r.sales.length + 1);
    const salesHeaders = rowValues(wb.getWorksheet("Sales")!, 1) as string[];
    expect(salesHeaders[0]).toBe("Tipo");
    expect(salesHeaders).not.toContain("kg contados"); // inputs only: it is a backup of what is stored
    expect(wb.getWorksheet("Recipes")!.rowCount).toBeGreaterThan(1);
  });
});

describe("PDF exports (A4 portrait, header with app, user and time)", () => {
  const ctx = exportCtx("es");

  it("RFC report", async () => {
    const buf = await rfcPdf(r, ctx);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    const pages = await pdfPages(buf);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    const all = pages.join("\n");
    expect(all).toContain("Refrigerants RFC");
    expect(all).toContain("Usuario: Test User");
    expect(all).toContain("Generado: 14/12/26");
    expect(all).toContain("Resumen de stock: stock final (t)");
    expect(all).toContain("R-134a EU");
    expect(all).toContain("Resumen de WAC");
    expect(all).toContain("Página 1 de");
  });

  it("Dashboard report: filters, KPIs, charts, alarms and tables", async () => {
    const buf = await dashboardPdf(r, d, dashboardFilterList({ year: 2027 }, ctx.t), ctx);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    const all = (await pdfPages(buf)).join("\n");
    expect(all).toContain("Año = 2027");
    expect(all).toContain("Ventas contadas (t)");
    expect(all).toContain(ctx.f.n(d.kpis.countedSalesT, 1));
    expect(all).toContain("Roturas de stock previstas");
    expect(all).toContain("R-134a EU");
    expect(all).toContain("Cuota F-Gas 2027");
  });

  it("calendar reports mark nothing as missing and show the totals", async () => {
    const pf = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2027,
    });
    const all = (
      await pdfPages(await purchaseForecastPdf(pf, 2027, r.currentMonth, [["Año", "2027"]], ctx))
    ).join("\n");
    expect(all).toContain("Purchase Forecast 2027");
    expect(all).toContain(ctx.f.n(pf.byOrigin.Total.total, 0));
    const sf = salesForecast(r.movements, { year: 2027 });
    const all2 = (await pdfPages(await salesForecastPdf(sf, 2027, r.currentMonth, [], ctx))).join(
      "\n",
    );
    expect(all2).toContain("Sales Forecast 2027");
    expect(all2).toContain("de las cuales recicladas");
  });

  it("every report is A4 portrait", async () => {
    const pf = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2027,
    });
    const sf = salesForecast(r.movements, { year: 2027 });
    for (const buf of [
      await rfcPdf(r, ctx),
      await dashboardPdf(r, d, dashboardFilterList({ year: 2027 }, ctx.t), ctx),
      await purchaseForecastPdf(pf, 2027, r.currentMonth, [], ctx),
      await salesForecastPdf(sf, 2027, r.currentMonth, [], ctx),
    ]) {
      const doc = await getDocumentProxy(new Uint8Array(buf));
      for (let i = 1; i <= doc.numPages; i++) {
        const [, , w, h] = (await doc.getPage(i)).view;
        expect([Math.round(w!), Math.round(h!)]).toEqual([595, 842]);
      }
    }
  });

  it("a 12-month table fits the portrait content width without wrapping its figures", () => {
    const cols: PdfColumn[] = [
      { header: "Posición" },
      ...Array.from({ length: 12 }, (_, i) => ({
        header: ctx.f.monthShort(2027, i + 1),
        align: "right" as const,
      })),
      { header: "Primera rotura", align: "right" },
      { header: "Stock mínimo", align: "right" },
      { header: "Mes del mínimo", align: "right" },
    ];
    const row = [
      "R-1234ze (aerosol) CN",
      ...Array(12).fill("-1.234,5"),
      "ene 27",
      "-1.234,5",
      "dic 27",
    ];
    const fit = fitTable(cols, [row, row], CONTENT_W, 7, true);
    expect(fit.widths.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(CONTENT_W + 0.01);
    expect(fit.fontSize).toBeGreaterThanOrEqual(5.5);
    // every figure fits its column (2 pt of padding on each side)
    for (let i = 1; i < row.length; i++)
      expect(textWidth(row[i]!, fit.fontSize) + 4).toBeLessThanOrEqual(fit.widths[i]!);
  });

  it("works in English", async () => {
    const en = exportCtx("en");
    const all = (await pdfPages(await rfcPdf(r, en))).join("\n");
    expect(all).toContain("Stock summary: closing stock (t)");
    expect(all).toContain("User: Test User");
  });
});
