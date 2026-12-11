import { describe, expect, it } from "vitest";
import { dashboard, purchaseForecast, salesForecast, type EngineResult } from "@/engine";
import { engineResult, fixture, hasGoldenData, same } from "./load";

type Plain = string | number | boolean | null;
type Grid = Plain[][];
const COLS = "ABCDEFGHIJKLMNOP";
const cellAddr = (col: number, row: number) => `${COLS[col]}${row}`;

async function ctx(r: EngineResult) {
  return {
    movements: r.movements,
    rfc: r.rfc,
    settings: r.input.settings,
    currentMonth: r.currentMonth,
  };
}

describe.skipIf(!hasGoldenData)("golden – RFC vs Excel", () => {
  it("closing stock, summary and WAC match section 1 / 1b", async () => {
    const r = await engineResult(false);
    const { summary } = fixture<{ summary: Grid }>("rfc");
    const bad: string[] = [];

    // Section 1 (rows 5..29): closing stock, first break, min, month of min
    const section1 = summary.slice(1, 26);
    expect(r.rfc.rows.map((x) => x.def.key)).toEqual(section1.map((x) => x[0]));
    section1.forEach((row, k) => {
      const e = r.rfc.rows[k]!;
      for (let m = 0; m < 12; m++) {
        if (!same(e.months[m]!.closing, row[m + 1]))
          bad.push(`${e.def.key} closing m${m}: ${e.months[m]!.closing} vs ${row[m + 1]}`);
      }
      if (!same(e.summary.firstBreakMonth, row[13]))
        bad.push(`${e.def.key} firstBreak ${e.summary.firstBreakMonth} vs ${row[13]}`);
      if (!same(e.summary.minStock, row[14]))
        bad.push(`${e.def.key} min ${e.summary.minStock} vs ${row[14]}`);
      if (!same(e.summary.minMonth, row[15]))
        bad.push(`${e.def.key} minMonth ${e.summary.minMonth} vs ${row[15]}`);
    });

    // Section 1b (rows 33..51): WAC for the 19 positions
    const section1b = summary.slice(29, 48);
    for (const row of section1b) {
      const e = r.rfc.rows.find((x) => x.def.key === row[0]);
      if (!e) {
        bad.push(`missing WAC row ${row[0]}`);
        continue;
      }
      for (let m = 0; m < 12; m++) {
        if (!same(e.months[m]!.wac, row[m + 1]))
          bad.push(`${e.def.key} wac m${m}: ${e.months[m]!.wac} vs ${row[m + 1]}`);
      }
    }
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });

  it("detail blocks (section 2) match flow by flow", async () => {
    const r = await engineResult(false);
    const { detail } = fixture<{ detail: Grid }>("rfc");
    const labels: Array<
      [string, (m: EngineResult["rfc"]["rows"][number]["months"][number]) => unknown]
    > = [
      ["Opening stock", (m) => m.opening],
      ["Purchases – confirmed", (m) => m.purchasesConfirmed],
      ["Purchases – forecast", (m) => m.purchasesForecast],
      ["Adjustments in", (m) => m.adjustmentsIn],
      ["Sales – confirmed", (m) => m.salesConfirmed],
      ["Sales – forecast", (m) => m.salesForecast],
      ["Adjustments out", (m) => m.adjustmentsOut],
      ["of which reclaimed (sales)", (m) => m.reclaimedSales],
      ["Closing stock (mT)", (m) => m.closing],
      ["WAC (€/kg)", (m) => m.wac],
      ["Stock value (k€)", (m) => m.stockValue],
    ];
    const bad: string[] = [];
    let blocks = 0;
    detail.forEach((row, i) => {
      const e = r.rfc.rows.find((x) => !x.def.isTotal && x.def.key === row[0]);
      if (!e || detail[i + 1]?.[0] !== "Opening stock") return;
      blocks++;
      labels.forEach(([label, get], k) => {
        const fx = detail[i + 1 + k]!;
        if (fx[0] !== label) {
          bad.push(`${e.def.key}: expected label ${label}, got ${fx[0]}`);
          return;
        }
        for (let m = 0; m < 12; m++) {
          if (!same(get(e.months[m]!), fx[m + 1]))
            bad.push(`${e.def.key} ${label} m${m}: ${get(e.months[m]!)} vs ${fx[m + 1]}`);
        }
      });
      // status: the Excel only knows BREAK/OK here; "Pending opening stock" is the deliberate
      // deviation 8 (all-zero Opening lines = pending inventory)
      const fxStatus = detail[i + 1 + labels.length]!;
      for (let m = 0; m < 12; m++) {
        const s = e.months[m]!.status;
        if (s === "Pending opening stock") continue;
        if (!same(s, fxStatus[m + 1]))
          bad.push(`${e.def.key} status m${m}: ${s} vs ${fxStatus[m + 1]}`);
      }
    });
    expect(blocks).toBe(19);
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });

  it("flags pending inventory exactly for positions whose Opening lines are all 0", async () => {
    const r = await engineResult(false);
    const pending = r.rfc.rows
      .filter((x) => !x.def.isTotal && x.openingPendingInventory)
      .map((x) => x.def.key);
    expect(pending).toEqual([
      "R-134a EU",
      "R-134a CN",
      "R-410A EU",
      "R-410A CN",
      "R-125 EU",
      "R-125 CN",
      "R-32 EU",
      "R-32 CN",
      "R-227ea EU",
      "R-227ea CN",
      "R-1234yf",
      "R-448A",
      "R-449A",
      "R-513A",
      "R-454B",
      "R-454C",
      "R-455A",
    ]);
  });
});

describe.skipIf(!hasGoldenData)("golden – products", () => {
  it("cost ref, non-stock cost, self % and recipe total match", async () => {
    const r = await engineResult(false);
    const fx =
      fixture<
        Record<string, { costRef: Plain; nonStockCost: Plain; selfPct: Plain; recipeTotal: Plain }>
      >("products");
    const bad: string[] = [];
    for (const [name, f] of Object.entries(fx)) {
      const c = r.productCalcs.get(name);
      if (!c) {
        bad.push(`missing ${name}`);
        continue;
      }
      if (!same(c.costRef, f.costRef)) bad.push(`${name} costRef ${c.costRef} vs ${f.costRef}`);
      if (!same(c.nonStockCost, f.nonStockCost))
        bad.push(`${name} nonStock ${c.nonStockCost} vs ${f.nonStockCost}`);
      if (!same(c.selfPct, f.selfPct)) bad.push(`${name} self ${c.selfPct} vs ${f.selfPct}`);
      if (!same(c.recipeTotal, f.recipeTotal))
        bad.push(`${name} total ${c.recipeTotal} vs ${f.recipeTotal}`);
    }
    expect(Object.keys(fx).length).toBe(66);
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });
});

describe.skipIf(!hasGoldenData)("golden – Dashboard (Year = 2026, rest All)", () => {
  it("KPIs, data checks, quota, monthly tables and charts match", async () => {
    const r = await engineResult(false);
    const d = dashboard(await ctx(r), { year: 2026 });
    const fx = fixture<Record<string, Plain>>("dashboard");
    const bad: string[] = [];
    const chk = (name: string, a: unknown, addr: string, tol?: number) =>
      same(a, fx[addr], tol) || bad.push(`${name} (${addr}): engine=${a} excel=${fx[addr]}`);

    chk("countedSalesT", d.kpis.countedSalesT, "C12");
    // The Excel shows 59.1416 reclaimed and Jan = 60.704 total for sales: (see deviation 1 for forecasts only)
    chk("countedSalesKEur", d.kpis.countedSalesKEur, "G12");
    chk("countedPurchasesT", d.kpis.countedPurchasesT, "K12");
    chk("countedPurchasesKEur", d.kpis.countedPurchasesKEur, "O12");
    chk("margin", d.kpis.marginKEur, "C13");
    chk("lines", d.kpis.lines, "C14");
    chk("avgSalesPrice", d.kpis.avgSalesPrice, "K13");
    chk("avgPurchasePrice", d.kpis.avgPurchasePrice, "O13");
    chk("grossOffered", d.kpis.grossOfferedKEur, "G14");
    chk("weightedPipeline", d.kpis.weightedPipelineKEur, "K14");
    chk("conversion", d.kpis.conversion, "O14");
    chk("reclaimed", d.kpis.reclaimedSalesT, "C15");
    chk("breaks", d.kpis.positionsWithBreak, "G15");
    chk("salesWithMargin", d.kpis.salesWithMargin, "O15");
    chk("data checks purchases", r.quality.purchasesWithMissing.length, "N4");
    chk("data checks sales", r.quality.salesWithMissing.length, "N5");
    chk("data checks total", r.quality.totalLinesToReview, "N6");
    chk("recipe != 100%", r.quality.productsRecipeNot100.length, "N7");

    for (let m = 0; m < 12; m++) {
      const row = 103 + m;
      chk(`quota actual m${m}`, d.quota.months[m]!.actual, `C${row}`);
      chk(`quota planned m${m}`, d.quota.months[m]!.planned, `D${row}`);
      chk(`quota cumulative m${m}`, d.quota.months[m]!.cumulative, `E${row}`);
      chk(`sales € m${m}`, d.salesTable[m]!.countedKEur * 1000, `C${120 + m}`);
      chk(`margin € m${m}`, d.salesTable[m]!.marginKEur * 1000, `D${120 + m}`);
      chk(`salesT m${m}`, d.salesVsPurchases[m]!.salesT, `C${137 + m}`);
      chk(`purchasesT m${m}`, d.salesVsPurchases[m]!.purchasesT, `D${137 + m}`);
      chk(`marginKEur m${m}`, d.marginByMonth[m]!.kEur, `E${137 + m}`);
      chk(`stock EU+simple m${m}`, d.stockProjection[0]!.points[m]!.value, `K${137 + m}`);
      chk(`stock CN m${m}`, d.stockProjection[1]!.points[m]!.value, `L${137 + m}`);
    }
    d.topCustomers.forEach((t, i) => {
      chk(`top ${i} name`, t.customer, `G${137 + i}`);
      chk(`top ${i} k€`, t.kEur, `H${137 + i}`);
    });

    // alarms: break list (rows 74..)
    const fxBreaks = ["R-134a EU", "R-410A EU", "R-410A CN", "R-513A"];
    expect(d.alarms.breaks.map((b) => b.position)).toEqual(fxBreaks);
    expect(bad.slice(0, 25), `${bad.length} differences`).toEqual([]);
  });
});

describe.skipIf(!hasGoldenData)("golden – Purchase Forecast (2026)", () => {
  it("origin table, CN quota and calendar match", async () => {
    const r = await engineResult(false);
    const f = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2026,
    });
    const fx = fixture<Record<string, Plain>>("purchase-forecast");
    const bad: string[] = [];
    const rows: Array<[keyof typeof f.byOrigin, number]> = [
      ["EU", 13],
      ["CN", 14],
      ["Total", 15],
    ];
    for (const [k, row] of rows) {
      for (let m = 0; m < 12; m++)
        if (!same(f.byOrigin[k].months[m], fx[cellAddr(3 + m, row)]))
          bad.push(`${k} m${m}: ${f.byOrigin[k].months[m]} vs ${fx[cellAddr(3 + m, row)]}`);
      if (!same(f.byOrigin[k].total, fx[`P${row}`]))
        bad.push(`${k} total ${f.byOrigin[k].total} vs ${fx[`P${row}`]}`);
    }
    for (let m = 0; m < 12; m++) {
      if (!same(f.cnQuotaView[m]!.tco2eq, fx[cellAddr(3 + m, 19)])) bad.push(`quota m${m}`);
      if (!same(f.cnQuotaView[m]!.cumulative, fx[cellAddr(3 + m, 20)])) bad.push(`cum m${m}`);
    }
    // calendar by product: rows from 25 on in the sheet (B = category, C = product)
    const sheetRows: Array<{ product: string; months: Plain[]; total: Plain }> = [];
    for (let row = 25; row < 200; row++) {
      const p = fx[`C${row}`];
      if (typeof p !== "string" || p === "Product" || fx[`B${row}`] === undefined) {
        if (sheetRows.length) break;
        continue;
      }
      sheetRows.push({
        product: p,
        months: Array.from({ length: 12 }, (_, m) => fx[cellAddr(3 + m, row)] ?? null),
        total: fx[`P${row}`] ?? null,
      });
    }
    expect(sheetRows.length).toBeGreaterThan(5);
    expect(f.calendar.map((c) => c.label)).toEqual(sheetRows.map((s) => s.product));
    f.calendar.forEach((c, i) => {
      if (!same(c.total, sheetRows[i]!.total))
        bad.push(`cal ${c.label} total ${c.total} vs ${sheetRows[i]!.total}`);
    });
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });
});

describe.skipIf(!hasGoldenData)("golden – Sales Forecast (2026)", () => {
  it("channel table (with the Integration/January correction) and calendar match", async () => {
    const r = await engineResult(false);
    const f = salesForecast(r.movements, { year: 2026 });
    const fx = fixture<Record<string, Plain>>("sales-forecast");
    const bad: string[] = [];
    const rows: Array<[keyof typeof f.byChannel, number]> = [
      ["Distribution", 16],
      ["Integration", 17],
      ["Total", 18],
      ["Reclaimed", 19],
    ];
    for (const [k, row] of rows) {
      for (let m = 0; m < 12; m++) {
        // DOMAIN_RULES §9.1: Excel cell D17 (January, Integration) wrongly filters by Distribution,
        // and the Total row inherits it. Expected correct difference: +1 784 kg in January.
        if (m === 0 && (k === "Integration" || k === "Total")) continue;
        if (!same(f.byChannel[k].months[m], fx[cellAddr(3 + m, row)]))
          bad.push(`${k} m${m}: ${f.byChannel[k].months[m]} vs ${fx[cellAddr(3 + m, row)]}`);
      }
    }
    expect(f.byChannel.Integration.total).toBeCloseTo(370714.7, 6);
    expect(f.byChannel.Total.total).toBeCloseTo(607869.7, 6);
    expect(f.byChannel.Integration.months[0]! - (fx["D17"] as number)).toBeCloseTo(1784, 6);

    const sheetRows: Array<{ key: string; total: Plain }> = [];
    for (let row = 23; row < 400; row++) {
      const p = fx[`C${row}`];
      if (typeof p !== "string") {
        if (sheetRows.length) break;
        continue;
      }
      sheetRows.push({ key: p, total: fx[`P${row}`] ?? null });
    }
    expect(f.calendar.map((c) => c.label)).toEqual(sheetRows.map((s) => s.key));
    f.calendar.forEach((c, i) => {
      if (!same(c.total, sheetRows[i]!.total))
        bad.push(`cal ${c.label} total ${c.total} vs ${sheetRows[i]!.total}`);
    });
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });
});
