import type { Ctx } from "./context";
import { rfcMonths } from "./dates";
import type {
  MonthFlow,
  MonthStatus,
  PurchaseLine,
  RfcResult,
  RfcRow,
  RfcSummary,
  SaleLine,
  TotalDef,
} from "./types";

const T = 1000;
/** round(x, 3) used for break detection (DOMAIN_RULES §3.4) */
export function round3(x: number): number {
  return Math.round((x + Number.EPSILON) * 1000) / 1000;
}

function sum(values: Array<number | null>): number | null {
  let s = 0;
  for (const v of values) {
    if (v === null) return null;
    s += v;
  }
  return s;
}

function summarize(months: MonthFlow[]): RfcSummary {
  let firstBreakMonth: string | null = null;
  let minStock: number | null = null;
  let minMonth: string | null = null;
  for (const m of months) {
    if (m.closing === null) continue;
    if (firstBreakMonth === null && round3(m.closing) < 0) firstBreakMonth = m.monthKey;
    if (minStock === null || m.closing < minStock) {
      minStock = m.closing;
      minMonth = m.monthKey;
    }
  }
  return { firstBreakMonth, minStock, minMonth };
}

export function computeRfc(ctx: Ctx, purchases: PurchaseLine[], sales: SaleLine[]): RfcResult {
  const months = rfcMonths(ctx.input.settings.openingDate);
  const openingMonth = months[0]!;
  const monthIdx = new Map(months.map((m, i) => [m, i]));

  const rowsByKey = new Map<string, RfcRow>();
  const rows: RfcRow[] = [];

  for (const def of ctx.model.rows) {
    if (def.isTotal) continue;
    const p = def.key;

    const zero = () => months.map(() => 0 as number | null);
    const pc = zero();
    const pf = zero();
    const adjIn = zero();
    const sc = zero();
    const sf = zero();
    const adjOut = zero();
    const recl = zero();
    const pv = months.map(() => 0); // Σ kg × price of Purchase lines (kg·€)
    const pendingCostMonth = months.map(() => false);
    // WAC fixed by an Adjustment purchase line that carries a price (the latest delivery date wins)
    const wacSet = months.map(() => null as { date: string; price: number } | null);
    let invalidFrom = Infinity; // month index from which aerosol % is pending

    // ----- opening lines
    let openingKgSum = 0;
    let openingNumeric = 0;
    let openingValue = 0;
    let openingMissingPrice = false;
    let openingLineCount = 0;
    let openingNonZero = false;
    for (const l of purchases) {
      if (l.type !== "Opening" || l.monthKey !== openingMonth) continue;
      if (!(p in l.positions)) continue;
      openingLineCount++;
      const kg = l.positions[p];
      if (kg === null || kg === undefined) continue;
      openingNumeric++;
      openingKgSum += kg;
      if (kg !== 0) openingNonZero = true;
      if (kg > 0) {
        if (l.price === null) openingMissingPrice = true;
        else openingValue += kg * l.price;
      }
    }
    const opening0: number | null = openingNumeric > 0 ? openingKgSum / T : null;
    const wacOpen: number | null =
      openingKgSum > 0 && !openingMissingPrice ? openingValue / openingKgSum : null;
    const openingPendingInventory =
      openingLineCount === 0 || (openingNumeric > 0 && !openingNonZero);

    // ----- purchase flows
    for (const l of purchases) {
      const i = l.monthKey ? monthIdx.get(l.monthKey) : undefined;
      if (i === undefined || !(p in l.positions)) continue;
      const kg = l.positions[p] ?? null;
      const add = (arr: Array<number | null>) => {
        arr[i] = kg === null || arr[i] === null ? null : arr[i]! + kg / T;
      };
      if (l.type === "Purchase") {
        if (l.basis === "Confirmed") add(pc);
        else if (l.basis === "Forecast") add(pf);
        if (kg !== null && kg > 0) {
          if (l.price === null) pendingCostMonth[i] = true;
          else pv[i]! += kg * l.price;
        }
      } else if (l.type === "Adjustment") {
        add(adjIn);
        if (l.price !== null && Number.isFinite(l.price)) {
          const date = l.deliveryDate ?? "";
          const cur = wacSet[i];
          if (!cur || date >= cur.date) wacSet[i] = { date, price: l.price };
        }
      }
    }

    // ----- sales flows
    for (const l of sales) {
      const i = l.monthKey ? monthIdx.get(l.monthKey) : undefined;
      if (!(p in l.positions)) continue;
      const kg = l.positions[p] ?? null;
      if (kg === null && l.monthKey && l.monthKey >= openingMonth) {
        invalidFrom = Math.min(invalidFrom, i ?? (l.monthKey > months[11]! ? Infinity : 0));
      }
      if (i === undefined) continue;
      const add = (arr: Array<number | null>) => {
        arr[i] = kg === null || arr[i] === null ? null : arr[i]! + kg / T;
      };
      if (l.type === "Sale") {
        if (l.basis === "Confirmed") add(sc);
        else if (l.basis === "Forecast") add(sf);
        if (l.reclaimed) add(recl);
      } else if (l.type === "Adjustment") add(adjOut);
    }

    // ----- monthly stock / WAC / status
    const flows: MonthFlow[] = [];
    let prevClosing: number | null = opening0;
    let prevWac: number | null = wacOpen;
    months.forEach((monthKey, i) => {
      const pendingAerosol = i >= invalidFrom;
      const opening = i === 0 ? opening0 : prevClosing;
      const purchasesKg = (pc[i] ?? 0) + (pf[i] ?? 0);
      let closing: number | null = null;
      if (opening !== null && !pendingAerosol) {
        const parts = [pc[i]!, pf[i]!, adjIn[i]!, sc[i]!, sf[i]!, adjOut[i]!];
        closing = parts.some((x) => x === null)
          ? null
          : opening + pc[i]! + pf[i]! + adjIn[i]! - sc[i]! - sf[i]! - adjOut[i]!;
      }

      // WAC (§3.3)
      const base = Math.max(opening ?? 0, 0);
      const pvT = pv[i]! / T;
      const fixed = wacSet[i];
      const costPending = pendingCostMonth[i]! && !fixed;
      let wac: number | null;
      if (fixed) wac = fixed.price;
      else if (costPending) wac = null;
      else if (base + purchasesKg <= 0) wac = prevWac;
      else if (prevWac === null) wac = purchasesKg > 0 ? pvT / purchasesKg : null;
      else wac = (base * prevWac + pvT) / (base + purchasesKg);

      const stockValue = closing !== null && wac !== null ? closing * wac : null;

      let status: MonthStatus;
      if (opening === null || openingPendingInventory) status = "Pending opening stock";
      else if (pendingAerosol) status = "Pending aerosol %";
      else if (costPending) status = "Pending cost";
      else if (closing !== null && round3(closing) < 0) status = "BREAK";
      else status = "OK";

      flows.push({
        monthKey,
        opening,
        purchasesConfirmed: pc[i]!,
        purchasesForecast: pf[i]!,
        adjustmentsIn: adjIn[i]!,
        salesConfirmed: sc[i]!,
        salesForecast: sf[i]!,
        adjustmentsOut: adjOut[i]!,
        reclaimedSales: recl[i]!,
        closing,
        wac,
        stockValue,
        status,
      });
      prevClosing = closing;
      prevWac = wac;
    });

    const row: RfcRow = {
      def,
      months: flows,
      wacOpen,
      openingPendingInventory,
      summary: summarize(flows),
    };
    rowsByKey.set(p, row);
    rows.push(row);
  }

  // ----- totals, interleaved in model order
  const ordered: RfcRow[] = [];
  for (const def of ctx.model.rows) {
    if (!def.isTotal) {
      ordered.push(rowsByKey.get(def.key)!);
      continue;
    }
    const members = def.members.map((k) => rowsByKey.get(k)!);
    ordered.push(totalRow(def, members, months));
  }

  return { months, rows: ordered, positions: ctx.model.positions };
}

function totalRow(def: TotalDef, members: RfcRow[], months: string[]): RfcRow {
  const flows: MonthFlow[] = months.map((monthKey, i) => {
    const col = members.map((m) => m.months[i]!);
    const s = (f: (x: MonthFlow) => number | null) => sum(col.map(f));
    const closing = s((x) => x.closing);
    const status: MonthStatus = col.some((x) => x.status === "Pending opening stock")
      ? "Pending opening stock"
      : col.some((x) => x.status === "Pending aerosol %")
        ? "Pending aerosol %"
        : col.some((x) => x.status === "Pending cost")
          ? "Pending cost"
          : closing !== null && round3(closing) < 0
            ? "BREAK"
            : "OK";
    return {
      monthKey,
      opening: s((x) => x.opening),
      purchasesConfirmed: s((x) => x.purchasesConfirmed),
      purchasesForecast: s((x) => x.purchasesForecast),
      adjustmentsIn: s((x) => x.adjustmentsIn),
      salesConfirmed: s((x) => x.salesConfirmed),
      salesForecast: s((x) => x.salesForecast),
      adjustmentsOut: s((x) => x.adjustmentsOut),
      reclaimedSales: s((x) => x.reclaimedSales),
      closing,
      wac: null,
      stockValue: s((x) => x.stockValue),
      status,
    };
  });
  return {
    def: { isTotal: true, ...def },
    months: flows,
    wacOpen: null,
    openingPendingInventory: members.some((m) => m.openingPendingInventory),
    summary: summarize(flows),
  };
}
