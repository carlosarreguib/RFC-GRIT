import { describe, expect, it } from "vitest";
import { opening, product, purchase, run, sale, PRODUCTS } from "./helpers";

describe("R10 – reference cost", () => {
  it("std cost wins; otherwise the latest delivered counted purchase with price > 0", () => {
    const r = run({
      purchases: [
        purchase({ product: "R-1234yf", origin: null, price: 10, deliveryDate: "2027-02-01" }),
        purchase({ product: "R-1234yf", origin: null, price: 12, deliveryDate: "2027-05-01" }),
        purchase({
          product: "R-1234yf",
          origin: null,
          price: 99,
          deliveryDate: "2027-09-01",
          status: "Lost",
        }),
        purchase({ product: "R-1234yf", origin: null, price: 0, deliveryDate: "2027-11-01" }),
      ],
      input: { products: PRODUCTS.map((p) => (p.name === "R-143a" ? { ...p, stdCost: 7 } : p)) },
    });
    expect(r.productCalcs.get("R-1234yf")!.costRef).toBe(12);
    expect(r.productCalcs.get("R-143a")!.costRef).toBe(7);
    expect(r.productCalcs.get("R-290")!.costRef).toBeNull();
  });

  it("ties on delivery date go to the line created later", () => {
    const r = run({
      purchases: [
        purchase({ product: "R-1234yf", origin: null, price: 10, deliveryDate: "2027-02-01" }),
        purchase({ product: "R-1234yf", origin: null, price: 11, deliveryDate: "2027-02-01" }),
      ],
    });
    expect(r.productCalcs.get("R-1234yf")!.costRef).toBe(11);
  });
});

describe("R11 – non-stock cost", () => {
  const withCosts = (costs: Record<string, number>) =>
    PRODUCTS.map((p) => (p.name in costs ? { ...p, stdCost: costs[p.name]! } : p));

  it("Σ share × cost for non-stock components and the product itself (self %)", () => {
    const r = run({ input: { products: withCosts({ "R-290": 2, "R-143a": 5, "HC-MIX": 10 }) } });
    const c = r.productCalcs.get("HC-MIX")!;
    expect(c.selfPct).toBeCloseTo(0.88);
    expect(c.nonStockCost).toBeCloseTo(0.1 * 2 + 0.02 * 5 + 0.88 * 10);
  });

  it("components below 5 % without cost count as 0", () => {
    const r = run({ input: { products: withCosts({ "R-290": 2, "HC-MIX": 10 }) } }); // R-143a (2 %) has no cost
    expect(r.productCalcs.get("HC-MIX")!.nonStockCost).toBeCloseTo(0.1 * 2 + 0.88 * 10);
  });

  it("a component of 5 % or more without cost makes the result null", () => {
    const r = run({ input: { products: withCosts({ "R-143a": 5, "HC-MIX": 10 }) } }); // R-290 (10 %) has no cost
    expect(r.productCalcs.get("HC-MIX")!.nonStockCost).toBeNull();
  });

  it("self % ≥ 5 % without own cost → null", () => {
    const r = run({ input: { products: withCosts({ "R-290": 2, "R-143a": 5 }) } });
    expect(r.productCalcs.get("HC-MIX")!.nonStockCost).toBeNull();
  });

  it("recipe total is shares + self %", () => {
    const r = run({});
    expect(r.productCalcs.get("MIX")!.recipeTotal).toBeCloseTo(1);
    expect(r.productCalcs.get("MIX")!.selfPct).toBe(0);
  });
});

describe("R12 – cost and margin of a sale", () => {
  const base = [opening("R-1234yf", 10000, { price: 5, origin: null })];

  it("cost = Σ kg × WAC + non-stock cost; margin = counted amount − cost", () => {
    const r = run({
      purchases: base,
      sales: [sale({ product: "R-1234yf", qty: 3000, price: 8, date: "2027-02-10" })],
    });
    const l = r.sales[0]!;
    expect(l.cost).toBe(15000);
    expect(l.margin).toBe(9000);
    expect(l.marginPct).toBeCloseTo(9000 / 24000);
  });

  it("adds the non-stock cost of the mixture", () => {
    const products = PRODUCTS.map((p) => (p.name === "R-143a" ? { ...p, stdCost: 10 } : p));
    const r = run({
      purchases: [
        opening("R-134a", 10000, { price: 4 }),
        opening("R-1234ze", 10000, { price: 6, origin: null }),
        opening("R-1234ze (A)", 0, { price: 1, origin: null }),
      ],
      sales: [sale({ product: "MIX", qty: 1000, price: 20, aerosolPct: 0, date: "2027-02-10" })],
      input: { products },
    });
    // 500 kg R-134a EU × 4 + 200 kg ze × 6 + 1000 kg × (0.3 × 10)
    expect(r.sales[0]!.cost).toBeCloseTo(500 * 4 + 200 * 6 + 1000 * 3);
  });

  it("cost is null when a used position has no WAC that month", () => {
    const r = run({
      purchases: [opening("R-1234yf", 0, { origin: null })],
      sales: [sale({ product: "R-1234yf", qty: 10, date: "2027-02-10" })],
    });
    expect(r.sales[0]!.cost).toBeNull();
    expect(r.sales[0]!.margin).toBeNull();
  });

  it("cost is null for an invalid ze line and for a null non-stock cost", () => {
    const r = run({
      purchases: [
        opening("R-134a", 10000, { price: 4 }),
        opening("R-1234ze", 1000, { price: 6, origin: null }),
        opening("R-1234ze (A)", 10, { price: 1, origin: null }),
      ],
      sales: [
        sale({ product: "MIX", qty: 100, aerosolPct: null, date: "2027-02-10" }),
        sale({ product: "MIX", qty: 100, aerosolPct: 0, date: "2027-02-10" }),
      ],
    });
    expect(r.sales[0]!.cost).toBeNull(); // ze invalid
    expect(r.sales[1]!.cost).toBeNull(); // R-143a (30 %) has no cost
  });

  it("only Sale lines with counted kg > 0, dated at or after the opening date", () => {
    const r = run({
      purchases: base,
      sales: [
        sale({ product: "R-1234yf", qty: 10, date: "2026-12-10" }),
        sale({ product: "R-1234yf", qty: 10, status: "Quotation", date: "2027-02-10" }),
        sale({
          product: "R-1234yf",
          type: "Adjustment",
          qty: 10,
          date: "2027-02-10",
          status: null,
        }),
      ],
    });
    expect(r.sales.map((l) => l.cost)).toEqual([null, null, null]);
  });

  it("price 0 gives a cost but no margin", () => {
    const r = run({
      purchases: base,
      sales: [sale({ product: "R-1234yf", qty: 100, price: 0, date: "2027-02-10" })],
    });
    expect(r.sales[0]!.cost).toBe(500);
    expect(r.sales[0]!.margin).toBeNull();
  });
});

void product;
