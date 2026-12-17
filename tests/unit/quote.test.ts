import { describe, expect, it } from "vitest";
import {
  defaultFreight,
  igfKg,
  packageDeposits,
  packagesKg,
  quoteLine,
  quoteRecipe,
  quoteTotals,
  saleEuPct,
  type QuoteCost,
  type QuoteLineInput,
} from "@/engine";
import { product } from "./helpers";

/** DOMAIN_RULES §12. Illustrative costs and prices only: the real ones never go in the repository. */
const PRODUCTS = new Map(
  [
    product("R-410A", { gwp: 2088, splitEuCn: true, recipe: { "R-410A": 1 } }),
    product("R-134a", { gwp: 1430, splitEuCn: true, recipe: { "R-134a": 1 } }),
    product("R-125", { gwp: 3500, splitEuCn: true, recipe: { "R-125": 1 } }),
    product("R-143a", { gwp: 4470, recipe: { "R-143a": 1 } }),
    product("R-600", { gwp: 3, recipe: { "R-600": 1 } }),
    product("R-448A", { gwp: 1386, category: "HFO", recipe: {} }),
    product("R-407C", { gwp: 1773.85, recipe: { "R-125": 0.02, "R-134a": 0.52, "R-410A": 0.46 } }),
    product("R-417A", { gwp: 2346, recipe: { "R-125": 0.466, "R-134a": 0.5, "R-600": 0.034 } }),
    product("R-404A", { gwp: 3921.6, recipe: { "R-125": 0.44, "R-134a": 0.04, "R-143a": 0.52 } }),
  ].map((p) => [p.name, p]),
);
const COSTS = new Map<string, QuoteCost>([
  ["R-410A", { costEu: 20, costCn: 10 }],
  ["R-134a", { costEu: 18, costCn: 8 }],
  ["R-125", { costEu: 30, costCn: 6 }],
  ["R-143a", { costEu: null, costCn: 5 }],
  ["R-448A", { costEu: 40, costCn: null }],
]);
const PARAMS = { feePerTonne: 3, igfPerTonne: 15 };
const line = (over: Partial<QuoteLineInput>): QuoteLineInput => ({
  product: "R-410A",
  qty: 1000,
  gasPrice: 30,
  chargeFee: false,
  chargeIgf: false,
  royalty: 0,
  containers: 0,
  costPerContainer: 0,
  cnPct: {},
  include: true,
  ...over,
});

describe("quote line (§12)", () => {
  it("R-410A at 90 % EU / 10 % CN: cost 19 €/kg, fee 6.264 €/kg, 434.3 tCO2eq for 2 080 kg", () => {
    const r = quoteLine(line({ qty: 2080, cnPct: { "R-410A": 0.1 } }), PRODUCTS, COSTS, PARAMS);
    expect(r.costKg).toBeCloseTo(19, 9);
    expect(r.feeKg).toBeCloseTo(6.264, 9);
    expect(r.tco2eq).toBeCloseTo(434.304, 6);
    expect(r.components).toEqual([
      expect.objectContaining({ component: "R-410A", share: 1, cnPct: 0.1, canCn: true }),
    ]);
  });

  it("R-134a: gas price 28 and no fee charged, profit 8 €/kg, revenue 56 000 €", () => {
    const costs = new Map(COSTS).set("R-134a", { costEu: 20, costCn: null });
    const r = quoteLine(
      line({ product: "R-134a", qty: 2000, gasPrice: 28 }),
      PRODUCTS,
      costs,
      PARAMS,
    );
    expect(r.priceKg).toBeCloseTo(28, 9);
    expect(r.profitKg).toBeCloseTo(8, 9);
    expect(r.profitPct).toBeCloseTo(8 / 28, 9);
    expect(r.revenue).toBeCloseTo(56000, 6);
    expect(r.profit).toBeCloseTo(16000, 6);
    expect(r.tco2eq).toBe(0);
    expect(r.eurPerTco2eq).toBeNull();
  });

  it("royalty and shipping lower the profit; shipping is spread over the kg", () => {
    const r = quoteLine(
      line({ cnPct: { "R-410A": 0 }, royalty: 2.5, containers: 1, costPerContainer: 500 }),
      PRODUCTS,
      COSTS,
      PARAMS,
    );
    expect(r.costKg).toBe(20);
    expect(r.profitKg).toBeCloseTo(30 - 20 - 2.5 - 0.5, 9);
    expect(r.cost).toBeCloseTo(1000 * 22.5, 9);
    expect(r.shipment).toBe(500);
  });

  it("blends: share-weighted EU/CN cost, GWP of the CN part, CN profit on the gas price", () => {
    const r = quoteLine(
      line({
        product: "R-407C",
        qty: 100,
        gasPrice: 30,
        chargeFee: true,
        cnPct: { "R-410A": 0.1, "R-134a": 0.1 },
      }),
      PRODUCTS,
      COSTS,
      PARAMS,
    );
    const expected = 0.02 * 30 + 0.52 * (0.9 * 18 + 0.1 * 8) + 0.46 * (0.9 * 20 + 0.1 * 10);
    expect(r.costKg).toBeCloseTo(expected, 9);
    expect(r.feeKg).toBeCloseTo((1773.85 * 3) / 1000, 9);
    expect(r.tco2eq).toBeCloseTo((100 * (1430 * 0.52 * 0.1 + 2088 * 0.46 * 0.1)) / 1000, 9);
    // the charged fee goes to the EU, not to the CN profit: gas price − CN cost
    expect(r.profitCn).toBeCloseTo(100 * (0.52 * 0.1 * (30 - 8) + 0.46 * 0.1 * (30 - 10)), 9);
    expect(r.eurPerTco2eq).toBeCloseTo(r.profitCn! / r.tco2eq, 9);
  });

  it("a component without CN cost stays 100 % EU, whatever is requested", () => {
    const r = quoteLine(
      line({ product: "R-448A", cnPct: { "R-448A": 0.8 } }),
      PRODUCTS,
      COSTS,
      PARAMS,
    );
    expect(r.components[0]).toMatchObject({ canCn: false, cnPct: 0 });
    expect(r.costKg).toBeCloseTo(40, 9);
    expect(r.tco2eq).toBe(0);
  });

  it("every component starts at 0 % CN, even those with a CN cost; the user raises it", () => {
    const r = quoteLine(line({ qty: 2080 }), PRODUCTS, COSTS, PARAMS);
    expect(r.components[0]).toMatchObject({ cnPct: 0, canCn: true });
    expect(r.costKg).toBeCloseTo(20, 9);
    expect(r.tco2eq).toBe(0);
    // a component with only a CN cost has no EU cost to start from: it is flagged until set to 100 %
    const eu = quoteLine(line({ product: "R-404A" }), PRODUCTS, COSTS, PARAMS);
    expect(eu.components.every((c) => c.cnPct === 0)).toBe(true);
    expect(eu.missingCost).toEqual(["R-143a"]);
    const cn = quoteLine(
      line({ product: "R-404A", cnPct: { "R-143a": 1 } }),
      PRODUCTS,
      COSTS,
      PARAMS,
    );
    expect(cn.missingCost).toEqual([]);
    expect(cn.costKg).toBeCloseTo(0.44 * 30 + 0.04 * 18 + 0.52 * 5, 9);
  });

  it("missing cost: null when the component weighs ≥ 5 %, counted as 0 below 5 %", () => {
    // R-600 (3.4 %) has no cost at all: ignored
    const small = quoteLine(line({ product: "R-417A" }), PRODUCTS, COSTS, PARAMS);
    expect(small.missingCost).toEqual([]);
    expect(small.costKg).toBeCloseTo(0.466 * 30 + 0.5 * 18, 9);
    // R-143a forced to EU has no EU cost and weighs 52 %
    const big = quoteLine(
      line({ product: "R-404A", cnPct: { "R-143a": 0 } }),
      PRODUCTS,
      COSTS,
      PARAMS,
    );
    expect(big.missingCost).toEqual(["R-143a"]);
    expect(big.costKg).toBeNull();
    expect(big.profitKg).toBeNull();
    expect(big.cost).toBeNull();
  });

  it("% CN is clamped to 0–1; no price means no price, profit or CN profit", () => {
    const r = quoteLine(
      line({ cnPct: { "R-410A": 1.7 }, gasPrice: null }),
      PRODUCTS,
      COSTS,
      PARAMS,
    );
    expect(r.components[0]!.cnPct).toBe(1);
    expect(r.priceKg).toBeNull();
    expect(r.profitKg).toBeNull();
    expect(r.profitCn).toBeNull();
    expect(r.revenue).toBe(0);
  });

  it("recipe with self %: the product itself covers what the shares leave", () => {
    expect(quoteRecipe(PRODUCTS.get("R-448A")!)).toEqual([{ component: "R-448A", share: 1 }]);
    expect(quoteRecipe(product("X", { recipe: { "R-134a": 0.4 } }))).toEqual([
      { component: "R-134a", share: 0.4 },
      { component: "X", share: expect.closeTo(0.6, 12) },
    ]);
  });

  it("the sale gets % EU = 1 − % CN for the split components only", () => {
    const r = quoteLine(
      line({ product: "R-404A", cnPct: { "R-125": 0.25 } }),
      PRODUCTS,
      COSTS,
      PARAMS,
    );
    expect(saleEuPct(r, PRODUCTS)).toEqual({ "R-125": 0.75, "R-134a": 1 });
  });
});

describe("EU fee and IGF charged per line (§12)", () => {
  it("IGF: 15 €/tCO2eq × GWP for GWP ≥ 150, 0 below, at most 100 €/kg", () => {
    const p = { feePerTonne: 3, igfPerTonne: 15 };
    expect(igfKg({ gwp: 2088 }, p)).toBeCloseTo(31.32, 9);
    expect(igfKg({ gwp: 150 }, p)).toBeCloseTo(2.25, 9);
    expect(igfKg({ gwp: 149 }, p)).toBe(0);
    expect(igfKg({ gwp: 3 }, p)).toBe(0);
    expect(igfKg({ gwp: null }, p)).toBe(0);
    expect(igfKg({ gwp: 7000 }, p)).toBe(100);
    expect(igfKg({ gwp: 2088 }, { igfPerTonne: 20 })).toBeCloseTo(41.76, 9);
  });

  it("both ticked: the sale price is gas + fee, the customer pays gas + fee + IGF", () => {
    const r = quoteLine(line({ chargeFee: true, chargeIgf: true }), PRODUCTS, COSTS, PARAMS);
    expect(r.feeKg).toBeCloseTo(6.264, 9);
    expect(r.igfKg).toBeCloseTo(31.32, 9);
    expect(r.feeCharged).toBeCloseTo(6.264, 9);
    expect(r.igfCharged).toBeCloseTo(31.32, 9);
    expect(r.priceKg).toBeCloseTo(36.264, 9);
    expect(r.customerPriceKg).toBeCloseTo(67.584, 9);
    // the IGF is a tax: not revenue and not profit
    expect(r.revenue).toBeCloseTo(1000 * 36.264, 6);
    expect(r.profitKg).toBeCloseTo(36.264 - 20, 9);
  });

  it("unticked: nothing charged; an unticked fee is absorbed by the margin", () => {
    const r = quoteLine(line({}), PRODUCTS, COSTS, PARAMS);
    expect(r.feeKg).toBeCloseTo(6.264, 9);
    expect(r.feeCharged).toBe(0);
    expect(r.igfCharged).toBe(0);
    expect(r.priceKg).toBe(30);
    expect(r.customerPriceKg).toBe(30);
    expect(r.profitKg).toBeCloseTo(10, 9);
    // a gas under GWP 150 has no IGF to charge even if ticked
    const hc = quoteLine(
      line({ product: "R-600", chargeIgf: true }),
      PRODUCTS,
      new Map([["R-600", { costEu: 3, costCn: null }]]),
      PARAMS,
    );
    expect(hc.igfKg).toBe(0);
    expect(hc.customerPriceKg).toBe(30);
  });
});

describe("packages, deposit and freight (§12)", () => {
  it("kg = number of packages × kg per package", () => {
    expect(packagesKg(10, 10)).toBe(100);
    expect(packagesKg(1, 20000)).toBe(20000);
    expect(packagesKg(null, 10)).toBeNull();
    expect(packagesKg(3, null)).toBeNull();
  });

  it("deposit per package type: total packages of each format with a deposit, in format order", () => {
    const formats = [
      { code: "CYL12", depositEur: 50 },
      { code: "CYL27", depositEur: 90 },
      { code: "CYL61", depositEur: 130 },
      { code: "ISO", depositEur: 0 },
    ];
    expect(
      packageDeposits(
        [
          { formatCode: "CYL61", packages: 1 },
          { formatCode: "CYL12", packages: 3 },
          { formatCode: "ISO", packages: 1 },
          { formatCode: "CYL12", packages: 2 },
          { formatCode: null, packages: 4 },
          { formatCode: "CYL27", packages: null },
        ],
        formats,
      ),
    ).toEqual([
      { formatCode: "CYL12", packages: 5, unitEur: 50, amount: 250 },
      { formatCode: "CYL61", packages: 1, unitEur: 130, amount: 130 },
    ]);
    expect(packageDeposits([], formats)).toEqual([]);
  });

  it("freight: 30 € under 100 kg, included (0) from 100 kg", () => {
    const p = { freightEur: 30, freightFreeFromKg: 100 };
    expect(defaultFreight(99.9, p)).toBe(30);
    expect(defaultFreight(12, p)).toBe(30);
    expect(defaultFreight(100, p)).toBe(0);
    expect(defaultFreight(20000, p)).toBe(0);
    expect(defaultFreight(0, p)).toBe(0);
  });
});

describe("quote totals (§12)", () => {
  it("only included lines count, in every column", () => {
    const a = line({ qty: 2080, cnPct: { "R-410A": 0.1 } });
    const b = line({ product: "R-448A", qty: 500, gasPrice: 45 });
    const c = line({ product: "R-134a", qty: 9999, include: false });
    const rows = [a, b, c].map((input) => ({
      input,
      result: quoteLine(input, PRODUCTS, COSTS, PARAMS),
    }));
    const t = quoteTotals(rows);
    expect(t.lines).toBe(2);
    expect(t.qty).toBe(2580);
    expect(t.revenue).toBeCloseTo(2080 * 30 + 500 * 45, 6);
    expect(t.tco2eq).toBeCloseTo(434.304, 6);
    expect(t.profit).toBeCloseTo(rows[0]!.result.profit! + rows[1]!.result.profit!, 6);
    expect(t.profitPct).toBeCloseTo(t.profit! / t.revenue, 12);
    expect(t.eurPerTco2eq).toBeCloseTo(t.profitCn! / t.tco2eq, 12);
  });

  it("a line without cost leaves the cost and profit totals empty", () => {
    const input = line({ product: "R-404A", cnPct: { "R-143a": 0 } });
    const t = quoteTotals([{ input, result: quoteLine(input, PRODUCTS, COSTS, PARAMS) }]);
    expect(t.cost).toBeNull();
    expect(t.profit).toBeNull();
    expect(t.profitPct).toBeNull();
  });
});
