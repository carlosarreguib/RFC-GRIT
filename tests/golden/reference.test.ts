import { describe, expect, it } from "vitest";
import { dashboard, purchaseForecast, quotaTable, salesForecast } from "@/engine";
import { engineResult, hasGoldenData } from "./load";

/** DOMAIN_RULES §10 – reference values (currentMonth 2026-12-01, opening 2027-01-01, threshold 0.60). */
describe.skipIf(!hasGoldenData)("reference values (DOMAIN_RULES §10)", () => {
  it("sales 2026", async () => {
    const r = await engineResult(false);
    const sales = r.movements.filter((m) => m.type === "Sale" && m.year === 2026);
    const sum = (f: (m: (typeof sales)[number]) => number) => sales.reduce((a, m) => a + f(m), 0);
    expect(sum((m) => m.countedKg)).toBeCloseTo(607869.7, 6);
    expect(sum((m) => m.countedAmount)).toBeCloseTo(20600850.17, 4);
    expect(sum((m) => (m.channel === "Distribution" ? m.countedKg : 0))).toBeCloseTo(237155, 6);
    expect(sum((m) => (m.channel === "Integration" ? m.countedKg : 0))).toBeCloseTo(370714.7, 6); // corrected (§9.1)
    expect(sum((m) => m.amount)).toBeCloseTo(55200364.41, 4);
    expect(sum((m) => (m.basis === "Pipeline" ? m.weightedAmount : 0))).toBeCloseTo(5543343.707, 3);
    expect(sum((m) => (m.reclaimed ? m.countedKg : 0))).toBeCloseTo(59141.6, 6);
    const d = dashboard(
      {
        movements: r.movements,
        rfc: r.rfc,
        settings: r.input.settings,
        currentMonth: r.currentMonth,
      },
      { year: 2026 },
    );
    expect(d.kpis.conversion).toBeCloseTo(0.984447900466563, 12);
  });

  it("purchases 2026 and CN quota by year", async () => {
    const r = await engineResult(false);
    const p = r.movements.filter((m) => m.type === "Purchase" && m.year === 2026);
    expect(p.reduce((a, m) => a + m.countedKg, 0)).toBeCloseTo(728222, 6);
    expect(p.reduce((a, m) => a + m.countedAmount, 0)).toBeCloseTo(15696603.4, 4);
    const f = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2026,
    });
    expect(f.byOrigin.EU.total).toBe(463885);
    expect(f.byOrigin.CN.total).toBe(233900);
    const q = quotaTable(r.movements, 2026, r.input.settings);
    expect(q.totalPlanned).toBeCloseTo(214505.5, 6);
    expect(q.months.reduce((a, m) => a + m.actual, 0)).toBeCloseTo(173719.5, 6);
    expect(q.months[11]!.planned).toBe(40786);
    for (const [year, expected] of [
      [2023, 349117.4],
      [2024, 221520],
      [2025, 177760],
      [2026, 214505.5],
    ] as const) {
      expect(quotaTable(r.movements, year, r.input.settings).totalPlanned).toBeCloseTo(expected, 6);
    }
  });

  it("Dashboard Year = 2026", async () => {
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
    expect(d.kpis.lines).toBe(3617);
    expect(d.kpis.avgSalesPrice).toBeCloseTo(33.8902402439207, 10);
    expect(d.kpis.avgPurchasePrice).toBeCloseTo(21.5546954088176, 10);
    expect(d.kpis.positionsWithBreak).toBe(4);
    expect(d.topCustomers[0]!.customer).toEqual(expect.any(String));
    expect(d.topCustomers[0]!.kEur).toBeCloseTo(5672.099, 3);
    expect(d.topCustomers[1]!.customer).toEqual(expect.any(String));
    expect(d.topCustomers[1]!.kEur).toBeCloseTo(3162.0295, 4);
  });

  it("RFC 2027 closing stock and WAC", async () => {
    const r = await engineResult(false);
    const row = (key: string) => r.rfc.rows.find((x) => x.def.key === key)!;
    const closing = (key: string) => row(key).months.map((m) => m.closing);
    expect(closing("R-134a EU")).toEqual(Array(12).fill(-18.5));
    expect(closing("R-410A EU").map((x) => Number(x!.toFixed(6)))).toEqual([
      0,
      0,
      ...Array(10).fill(-10.8),
    ]);
    expect(closing("R-410A CN").map((x) => Number(x!.toFixed(6)))).toEqual([
      0,
      0,
      ...Array(10).fill(-7.2),
    ]);
    const r513 = closing("R-513A");
    expect(r513.slice(0, 7).map((x) => Number(x!.toFixed(6)))).toEqual(Array(7).fill(0));
    expect(r513.slice(7).map((x) => Number(x!.toFixed(6)))).toEqual(Array(5).fill(-0.165));
    expect(closing("R-1234ze")).toEqual(Array(12).fill(1));
    expect(closing("R-1234ze (A)").every((x) => Math.abs(x! - 0.01) < 1e-12)).toBe(true);
    expect(row("R-1234ze").months[0]!.wac).toBeCloseTo(4.15, 10);
    expect(row("R-1234ze (A)").months[0]!.wac).toBeCloseTo(2.0, 10);
    expect(row("R-1234ze").months[0]!.stockValue).toBeCloseTo(4.15, 10);
    expect(row("R-134a EU").months[0]!.wac).toBeNull();
  });

  it("Sales Forecast corrected Integration total", async () => {
    const r = await engineResult(false);
    expect(salesForecast(r.movements, { year: 2026 }).byChannel.Integration.total).toBeCloseTo(
      370714.7,
      6,
    );
  });
});
