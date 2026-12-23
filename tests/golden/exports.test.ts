import { describe, expect, it } from "vitest";
import { dashboard, purchaseForecast, salesForecast } from "@/engine";
import { allWorkbook } from "@/lib/export/all-xlsx";
import { dashboardFilterList } from "@/lib/export/filters-text";
import { dashboardPdf } from "@/lib/export/pdf/dashboard-pdf";
import { rfcPdf } from "@/lib/export/pdf/rfc-pdf";
import {
  dashboardWorkbook,
  purchaseForecastWorkbook,
  rfcWorkbook,
  salesForecastWorkbook,
} from "@/lib/export/view-xlsx";
import { exportCtx, pdfPages, readWorkbook, rowValues } from "../unit/export-helpers";
import { engineResult, hasGoldenData } from "./load";

/** The files must carry the same figures as the screens: DOMAIN_RULES §10 read back from the exports. */
describe.skipIf(!hasGoldenData)("exports with the real data (DOMAIN_RULES §10)", () => {
  const ctx = exportCtx("es");

  it("Dashboard Excel, Year = 2026", async () => {
    const r = await engineResult(false);
    const d = dashboard(
      {
        movements: r.movements,
        rfc: r.rfc,
        settings: r.input.settings,
        currentMonth: r.currentMonth,
      },
      { year: 2026 },
    );
    const wb = await readWorkbook(
      await dashboardWorkbook(r, d, dashboardFilterList({ year: 2026 }, ctx.t), ctx),
    );

    const kpi = (label: string) =>
      wb
        .getWorksheet("Resumen")!
        .getRows(1, 40)!
        .find((x) => String(x.getCell(1).value) === label)!
        .getCell(2).value as number;
    expect(kpi("Ventas contadas (t)")).toBeCloseTo(607.8697, 6);
    expect(kpi("Ventas contadas (k€)")).toBeCloseTo(20600.85017, 4);
    expect(kpi("Compras contadas (t)")).toBeCloseTo(728.222, 6);
    expect(kpi("Compras contadas (k€)")).toBeCloseTo(15696.6034, 4);
    expect(kpi("Nº de líneas")).toBe(3617);
    expect(kpi("Precio medio de venta")).toBeCloseTo(33.8902402439207, 9);
    expect(kpi("Precio medio de compra")).toBeCloseTo(21.5546954088176, 9);
    expect(kpi("Bruto ofertado (k€)")).toBeCloseTo(55200.36441, 4);
    expect(kpi("Pipeline ponderado (k€)")).toBeCloseTo(5543.343707, 5);
    expect(kpi("Conversión")).toBeCloseTo(0.984447900466563, 12);
    expect(kpi("Posiciones con rotura")).toBe(4);

    // movements sheet: one row per filtered line, counted kg of the sales add up to §10
    const mov = wb.getWorksheet("Movimientos")!;
    expect(mov.rowCount).toBe(3617 + 1);
    const hdr = rowValues(mov, 1) as string[];
    const [tCol, kgCol] = [hdr.indexOf("Tipo") + 1, hdr.indexOf("kg contados") + 1];
    let sales = 0;
    mov.eachRow(
      (row, n) =>
        n > 1 && row.getCell(tCol).value === "Sale" && (sales += Number(row.getCell(kgCol).value)),
    );
    expect(sales).toBeCloseTo(607869.7, 6);

    const quota = wb.getWorksheet("Cuota F-Gas")!;
    expect(quota.getRow(13).getCell(3).value).toBeCloseTo(40786, 6); // December forecast consumption
  });

  it("RFC Excel and PDF", async () => {
    const r = await engineResult(false);
    const wb = await readWorkbook(await rfcWorkbook(r, ctx));
    const stock = wb.getWorksheet("Stock (t)")!;
    const find = (key: string) => stock.getRows(2, 40)!.find((x) => x.getCell(1).value === key)!;
    expect(find("R-134a EU").getCell(2).value).toBeCloseTo(-18.5, 9);
    expect(find("R-410A EU").getCell(4).value).toBeCloseTo(-10.8, 9);
    expect(find("R-410A CN").getCell(4).value).toBeCloseTo(-7.2, 9);
    expect(find("R-513A").getCell(9).value).toBeCloseTo(-0.165, 9);
    expect(find("R-1234ze").getCell(2).value).toBe(1);
    expect(find("R-1234ze (A)").getCell(2).value).toBeCloseTo(0.01, 12);
    const wac = wb.getWorksheet("WAC (€ por kg)")!;
    expect(
      wac
        .getRows(2, 40)!
        .find((x) => x.getCell(1).value === "R-1234ze")!
        .getCell(2).value,
    ).toBeCloseTo(4.15, 9);

    const text = (await pdfPages(await rfcPdf(r, ctx))).join("\n");
    // the PDF shows the stock with 1 decimal (Excel: -18,500 -10,800 -7,200 -0,165)
    for (const s of ["R-134a EU", "-18,5", "-10,8", "-7,2", "-0,2", "4,15", "2,00"])
      expect(text).toContain(s);
  });

  it("Dashboard PDF shows the headline figures", async () => {
    const r = await engineResult(false);
    const d = dashboard(
      {
        movements: r.movements,
        rfc: r.rfc,
        settings: r.input.settings,
        currentMonth: r.currentMonth,
      },
      { year: 2026 },
    );
    const text = (
      await pdfPages(await dashboardPdf(r, d, dashboardFilterList({ year: 2026 }, ctx.t), ctx))
    ).join("\n");
    for (const s of [
      "Año = 2026",
      "607,9",
      "20.601",
      "728,2",
      "15.697",
      "3.617",
      "33,89",
      "98,4 %",
      d.topCustomers[0]!.customer,
      "R-513A",
    ])
      expect(text).toContain(s);
  });

  it("calendar Excel files match the screens, with the corrected Integration figure", async () => {
    const r = await engineResult(false);
    const pf = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2026,
    });
    const wb = await readWorkbook(await purchaseForecastWorkbook(pf, 2026, [], ctx));
    const origin = wb.getWorksheet("Por origen")!;
    expect(rowValues(origin, 2)[13]).toBe(463885);
    expect(rowValues(origin, 3)[13]).toBe(233900);
    expect(rowValues(origin, 4)[13]).toBe(728222);
    const q = wb.getWorksheet("Cuota CN")!;
    expect(rowValues(q, 2)[13]).toBeCloseTo(214505.5, 6);

    const sf = salesForecast(r.movements, { year: 2026 });
    const wb2 = await readWorkbook(await salesForecastWorkbook(sf, 2026, [], ctx));
    const ch = wb2.getWorksheet("Por canal")!;
    expect(rowValues(ch, 2)[13]).toBeCloseTo(237155, 6);
    expect(rowValues(ch, 3)[13]).toBeCloseTo(370714.7, 6);
    expect(rowValues(ch, 5)[13]).toBeCloseTo(59141.6, 6);
  });

  it("full export has every row of the migrated tables", async () => {
    const r = await engineResult(false);
    const wb = await readWorkbook(
      await allWorkbook(r, { companies: [], reps: [], incoterms: [] }, ctx),
    );
    expect(wb.getWorksheet("Purchases")!.rowCount).toBe(240 + 1);
    expect(wb.getWorksheet("Sales")!.rowCount).toBe(7091 + 1);
    expect(wb.getWorksheet("Products")!.rowCount).toBe(66 + 1);
  });
});
