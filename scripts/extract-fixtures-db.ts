/**
 * Regenerates the golden fixtures from the Supabase database (tests/fixtures-db/snapshot.json,
 * gitignored: real customers and prices). Run after every historical reload:
 *   npm run fixtures:extract:db
 *
 * Two kinds of expected values:
 *  - `raw`: aggregates computed straight from the stored rows, WITHOUT the engine's rules
 *    (independent check of the data and of the counting rules that are trivial to verify).
 *  - `engine`: a snapshot of the engine output for this data (regression guard, not independent).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import {
  dashboard,
  purchaseForecast,
  quotaTable,
  runEngine,
  salesForecast,
  stockAlerts,
} from "../src/engine";
import { loadEngineInput } from "../src/lib/data/load-engine-input";
import type { Database } from "../src/types/database";

export const CURRENT_MONTH = "2026-12-01";
const YEARS = [2023, 2024, 2025, 2026];

const pick = (m: { closing: number | null; wac: number | null; stockValue: number | null }) => ({
  closing: m.closing,
  wac: m.wac,
  stockValue: m.stockValue,
});

async function main() {
  process.loadEnvFile(".env.local");
  const sb = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const input = await loadEngineInput(sb);
  const r = runEngine(input, { currentMonth: CURRENT_MONTH, adjustmentsConsumeForecast: false });
  const gwp = new Map(input.products.map((p) => [p.name, p.gwp ?? 0]));

  // ---- raw aggregates (no engine)
  const yearOf = (d: string | null) => (d ? Number(d.slice(0, 4)) : null);
  const raw: Record<string, unknown> = {
    counts: {
      purchase: input.purchases.filter((p) => p.type === "Purchase").length,
      opening: input.purchases.filter((p) => p.type === "Opening").length,
      adjustment: input.purchases.filter((p) => p.type === "Adjustment").length,
      sales: input.sales.length,
    },
    purchasesByYear: {} as Record<number, unknown>,
  };
  for (const y of YEARS) {
    const ps = input.purchases.filter(
      (p) => p.type === "Purchase" && p.status === "Delivered" && yearOf(p.deliveryDate) === y,
    );
    (raw.purchasesByYear as Record<number, unknown>)[y] = {
      lines: ps.length,
      kg: ps.reduce((a, p) => a + (p.qty ?? 0), 0),
      eur: ps.reduce((a, p) => a + (p.qty ?? 0) * (p.price ?? 0), 0),
      cnQuotaTco2eq: ps
        .filter((p) => p.origin === "CN")
        .reduce((a, p) => a + ((p.qty ?? 0) * (gwp.get(p.product) ?? 0)) / 1000, 0),
    };
  }

  // ---- engine snapshot
  const ctx = {
    movements: r.movements,
    rfc: r.rfc,
    settings: r.input.settings,
    currentMonth: r.currentMonth,
  };
  const d = dashboard(ctx, { year: 2026 });
  const f = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
    year: 2026,
  });
  const engine = {
    purchases: Object.fromEntries(
      r.purchases.map((l) => [
        l.id,
        [l.basis, l.countedKg, l.countedAmount, l.amount, l.tco2eq, l.quotaTco2eq],
      ]),
    ),
    sales: Object.fromEntries(
      r.sales.map((l) => [
        l.id,
        [l.channel, l.basis, l.countedKg, l.countedAmount, l.weightedAmount, l.cost, l.margin],
      ]),
    ),
    rfc: Object.fromEntries(
      r.rfc.rows.map((x) => [
        x.def.key,
        x.months.map((m) => [m.closing, m.wac, m.stockValue, m.status]),
      ]),
    ),
    alerts: stockAlerts(r.rfc),
    dashboard2026: {
      kpis: d.kpis,
      topCustomers: d.topCustomers.slice(0, 5),
    },
    quota: Object.fromEntries(
      YEARS.map((y) => {
        const q = quotaTable(r.movements, y, r.input.settings);
        return [y, { planned: q.totalPlanned, actual: q.months.reduce((a, m) => a + m.actual, 0) }];
      }),
    ),
    purchaseForecast2026: { EU: f.byOrigin.EU.total, CN: f.byOrigin.CN.total },
    salesForecast2026: Object.fromEntries(
      Object.entries(salesForecast(r.movements, { year: 2026 }).byChannel).map(([k, v]) => [
        k,
        v.total,
      ]),
    ),
  };

  // ---- figures the e2e specs expect on screen (tests/e2e/expected.ts formats them)
  const row = (key: string) => r.rfc.rows.find((x) => x.def.key === key)!;
  const sf = salesForecast(r.movements, { year: 2026 }).byChannel;
  const qs = Object.fromEntries(
    YEARS.map((y) => [y, quotaTable(r.movements, y, r.input.settings)]),
  );
  const ui = {
    dashboard: {
      kpis: d.kpis,
      topCustomers: d.topCustomers.slice(0, 2),
      quotaActual: qs[2026]!.months.reduce((a, m) => a + m.actual, 0),
      quotaPlanned: qs[2026]!.totalPlanned,
      quotaDecember: qs[2026]!.months[11]!.planned,
      salesTableKEur: d.salesTable.reduce((a, m) => a + m.countedKEur, 0),
    },
    alerts: stockAlerts(r.rfc),
    rfc: {
      r134aEuClosingJan: row("R-134a EU").months[0]!.closing,
      ze: { ...pick(row("R-1234ze").months[0]!) },
      zeA: { ...pick(row("R-1234ze (A)").months[0]!) },
      zeTotalClosingJan: row("R-1234ze Total").months[0]!.closing,
    },
    purchaseForecast: {
      EU: f.byOrigin.EU.total,
      CN: f.byOrigin.CN.total,
      total: r.movements
        .filter((m) => m.type === "Purchase" && m.year === 2026)
        .reduce((a, m) => a + m.countedKg, 0),
      quotaByYear: Object.fromEntries(YEARS.map((y) => [y, qs[y]!.totalPlanned])),
      quotaDecember2026: qs[2026]!.months[11]!.planned,
    },
    salesForecast: {
      Distribution: sf.Distribution.total,
      Integration: sf.Integration.total,
      Total: sf.Total.total,
      Reclaimed: sf.Reclaimed.total,
      IntegrationJan: sf.Integration.months[0],
    },
    rows: {
      purchases: input.purchases.length,
      sales: input.sales.length,
      companies: (await sb.from("companies").select("id", { count: "exact", head: true })).count,
    },
  };

  mkdirSync("tests/fixtures-db", { recursive: true });
  writeFileSync(
    "tests/fixtures-db/snapshot.json",
    JSON.stringify({ generatedFor: CURRENT_MONTH, raw, engine, ui }),
  );
  console.log("wrote tests/fixtures-db/snapshot.json");
  console.log(
    JSON.stringify(
      { alerts: ui.alerts, rows: ui.rows, sf: ui.salesForecast, pf: ui.purchaseForecast },
      null,
      1,
    ),
  );
}

main();
