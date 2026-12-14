import { describe, expect, it } from "vitest";
import { engineResult, fixture, hasGoldenData, same } from "./load";

type Plain = string | number | boolean | null;
interface PFix {
  basis: string;
  effProb: number;
  amount: number;
  countedKg: number;
  countedAmount: number;
  tco2eq: number;
  quotaTco2eq: number;
  positions: Record<string, Plain>;
}
interface SFix extends Omit<PFix, "tco2eq" | "quotaTco2eq"> {
  channel: string;
  weightedAmount: number;
  salesOrigin: string;
  cost: Plain;
  margin: Plain;
  marginPct: Plain;
}

describe.skipIf(!hasGoldenData)("golden – per line vs Excel cached values", () => {
  it("purchases match line by line", async () => {
    const r = await engineResult(false);
    const fx = fixture<Record<string, PFix>>("purchases");
    const bad: string[] = [];
    expect(r.purchases.length).toBe(Object.keys(fx).length);
    const fxPurchases = Object.values(fx); // same order as the Excel rows (and as the imported rows)
    for (const [idx, l] of r.purchases.entries()) {
      const f = fxPurchases[idx]!;
      const chk = (name: string, a: unknown, b: unknown) =>
        same(a, b) || bad.push(`${l.id} ${name}: engine=${a} excel=${b}`);
      chk("basis", l.basis, f.basis);
      chk("effProb", l.effProb, f.effProb);
      chk("amount", l.amount, f.amount);
      chk("countedKg", l.countedKg, f.countedKg);
      chk("countedAmount", l.countedAmount, f.countedAmount);
      chk("tco2eq", l.tco2eq, f.tco2eq);
      chk("quota", l.quotaTco2eq, f.quotaTco2eq);
      for (const [pos, v] of Object.entries(f.positions)) {
        const e = l.positions[pos];
        chk(`pos ${pos}`, e === undefined ? 0 : e, v === null ? null : v);
      }
    }
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });

  it("sales match line by line", async () => {
    const r = await engineResult(false);
    const fx = fixture<Record<string, SFix>>("sales");
    const bad: string[] = [];
    expect(r.sales.length).toBe(Object.keys(fx).length);
    const fxSales = Object.values(fx);
    for (const [idx, l] of r.sales.entries()) {
      const f = fxSales[idx]!;
      const chk = (name: string, a: unknown, b: unknown) =>
        same(a, b) || bad.push(`${l.id} ${name}: engine=${a} excel=${b}`);
      chk("channel", l.channel, f.channel);
      chk("basis", l.basis, f.basis);
      chk("effProb", l.effProb, f.effProb);
      chk("amount", l.amount, f.amount);
      chk("weighted", l.weightedAmount, f.weightedAmount);
      chk("countedKg", l.countedKg, f.countedKg);
      chk("countedAmount", l.countedAmount, f.countedAmount);
      chk("origin", l.salesOrigin, f.salesOrigin);
      chk("cost", l.cost, f.cost);
      chk("margin", l.margin, f.margin);
      chk("marginPct", l.marginPct, f.marginPct);
      for (const [pos, v] of Object.entries(f.positions)) {
        const e = l.positions[pos];
        chk(`pos ${pos}`, e === undefined ? 0 : e, v);
      }
    }
    expect(bad.slice(0, 20), `${bad.length} differences`).toEqual([]);
  });
});
