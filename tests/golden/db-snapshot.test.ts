import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dashboard, purchaseForecast, quotaTable, salesForecast, stockAlerts } from "@/engine";
import { DB_FIXTURES_DIR, engineResult, hasDbGolden, same } from "./load";

type Cell = string | number | boolean | null;
interface Snapshot {
  raw: {
    counts: Record<string, number>;
    purchasesByYear: Record<
      string,
      { lines: number; kg: number; eur: number; cnQuotaTco2eq: number }
    >;
  };
  engine: {
    purchases: Record<string, Cell[]>;
    sales: Record<string, Cell[]>;
    rfc: Record<string, Cell[][]>;
    alerts: unknown[];
    dashboard2026: {
      kpis: Record<string, number | null>;
      topCustomers: Array<{ customer: string; kEur: number }>;
    };
    quota: Record<string, { planned: number; actual: number }>;
    purchaseForecast2026: { EU: number; CN: number };
    salesForecast2026: Record<string, number>;
  };
}
const snap = (): Snapshot =>
  JSON.parse(readFileSync(`${DB_FIXTURES_DIR}/snapshot.json`, "utf8")) as Snapshot;
const near = (a: number, b: number) => expect(same(a, b, 1e-9), `${a} vs ${b}`).toBe(true);

/**
 * Golden tests on the database data (regenerate with `npm run fixtures:extract:db`).
 * `raw` values are computed from the stored rows without the engine (independent);
 * `engine` values are a regression snapshot.
 */
describe.skipIf(!hasDbGolden)("golden (database) – independent raw aggregates", () => {
  it("row counts", async () => {
    const r = await engineResult(false);
    const { counts } = snap().raw;
    const n = (t: string) => r.input.purchases.filter((p) => p.type === t).length;
    expect(n("Purchase")).toBe(counts.purchase);
    expect(n("Opening")).toBe(counts.opening);
    expect(n("Adjustment")).toBe(counts.adjustment);
    expect(r.input.sales.length).toBe(counts.sales);
  });

  it("purchases by year: counted kg / € and CN quota equal the raw sums", async () => {
    const r = await engineResult(false);
    for (const [year, raw] of Object.entries(snap().raw.purchasesByYear)) {
      const p = r.movements.filter((m) => m.type === "Purchase" && m.year === Number(year));
      expect(p.length, `lines ${year}`).toBe(raw.lines);
      near(
        p.reduce((a, m) => a + m.countedKg, 0),
        raw.kg,
      );
      near(
        p.reduce((a, m) => a + m.countedAmount, 0),
        raw.eur,
      );
      near(quotaTable(r.movements, Number(year), r.input.settings).totalPlanned, raw.cnQuotaTco2eq);
    }
  });
});

describe.skipIf(!hasDbGolden)("golden (database) – engine snapshot", () => {
  it("purchase and sale lines", async () => {
    const r = await engineResult(false);
    const { purchases, sales } = snap().engine;
    expect(r.purchases.length).toBe(Object.keys(purchases).length);
    expect(r.sales.length).toBe(Object.keys(sales).length);
    const bad: string[] = [];
    for (const l of r.purchases) {
      const f = purchases[l.id];
      const e = [l.basis, l.countedKg, l.countedAmount, l.amount, l.tco2eq, l.quotaTco2eq];
      if (!f || !e.every((v, i) => same(v, f[i]))) bad.push(`P ${l.id}: ${e} vs ${f}`);
    }
    for (const l of r.sales) {
      const f = sales[l.id];
      const e = [
        l.channel,
        l.basis,
        l.countedKg,
        l.countedAmount,
        l.weightedAmount,
        l.cost,
        l.margin,
      ];
      if (!f || !e.every((v, i) => same(v, f[i]))) bad.push(`S ${l.id}: ${e} vs ${f}`);
    }
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });

  it("RFC closing stock, WAC, stock value and status per position and month", async () => {
    const r = await engineResult(false);
    const { rfc } = snap().engine;
    expect(r.rfc.rows.map((x) => x.def.key)).toEqual(Object.keys(rfc));
    const bad: string[] = [];
    for (const x of r.rfc.rows)
      x.months.forEach((m, i) => {
        const f = rfc[x.def.key]![i]!;
        [m.closing, m.wac, m.stockValue, m.status].forEach((v, k) => {
          if (!same(v, f[k])) bad.push(`${x.def.key} m${i} #${k}: ${v} vs ${f[k]}`);
        });
      });
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });

  it("stock alerts, dashboard 2026, quota, forecasts", async () => {
    const r = await engineResult(false);
    const s = snap().engine;
    expect(JSON.parse(JSON.stringify(stockAlerts(r.rfc)))).toEqual(s.alerts);
    const d = dashboard(
      {
        movements: r.movements,
        rfc: r.rfc,
        settings: r.input.settings,
        currentMonth: r.currentMonth,
      },
      { year: 2026 },
    );
    for (const [k, v] of Object.entries(s.dashboard2026.kpis))
      expect(same((d.kpis as unknown as Record<string, unknown>)[k], v), `kpi ${k}`).toBe(true);
    s.dashboard2026.topCustomers.forEach((c, i) => {
      expect(d.topCustomers[i]!.customer).toBe(c.customer);
      near(d.topCustomers[i]!.kEur, c.kEur);
    });
    for (const [y, q] of Object.entries(s.quota)) {
      const t = quotaTable(r.movements, Number(y), r.input.settings);
      near(t.totalPlanned, q.planned);
      near(
        t.months.reduce((a, m) => a + m.actual, 0),
        q.actual,
      );
    }
    const f = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2026,
    });
    near(f.byOrigin.EU.total, s.purchaseForecast2026.EU);
    near(f.byOrigin.CN.total, s.purchaseForecast2026.CN);
    for (const [ch, v] of Object.entries(salesForecast(r.movements, { year: 2026 }).byChannel))
      near(v.total, s.salesForecast2026[ch]!);
  });
});
