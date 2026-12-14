import { describe, expect, it } from "vitest";
import { stockAlerts } from "@/engine";
import { opening, purchase, run, sale } from "./helpers";

describe("stockAlerts (in-app stock-break alerts)", () => {
  it("no alerts when no position goes below zero", () => {
    const r = run({
      purchases: [opening("R-134a", 10000)],
      sales: [sale({ qty: 2000, date: "2027-03-10" })],
    });
    expect(stockAlerts(r.rfc)).toEqual([]);
  });

  it("an alert per position with its first break month, minimum and month of minimum", () => {
    const r = run({
      purchases: [opening("R-134a", 5000), purchase({ qty: 20000, deliveryDate: "2027-06-10" })],
      sales: [sale({ qty: 8000, date: "2027-03-10" })],
    });
    expect(stockAlerts(r.rfc)).toEqual([
      {
        position: "R-134a EU",
        firstBreakMonth: "2027-03-01",
        minStock: -3,
        minMonth: "2027-03-01",
        pendingInventory: false,
      },
    ]);
  });

  it("never reports the Totals, only the positions", () => {
    const r = run({
      purchases: [opening("R-134a", 1000)],
      sales: [sale({ qty: 3000, date: "2027-02-10" })],
    });
    const keys = stockAlerts(r.rfc).map((a) => a.position);
    expect(keys).toEqual(["R-134a EU"]);
    expect(keys.some((k) => k.endsWith("Total"))).toBe(false);
  });

  it("positions with an all-zero Opening are flagged as pending inventory, not dropped", () => {
    const r = run({
      purchases: [opening("R-134a", 0), opening("R-410A", 5000)],
      sales: [
        sale({ qty: 1000, date: "2027-02-10" }),
        sale({ product: "R-410A", qty: 9000, date: "2027-04-10" }),
      ],
    });
    const a = stockAlerts(r.rfc);
    expect(a.find((x) => x.position === "R-134a EU")!.pendingInventory).toBe(true);
    expect(a.find((x) => x.position === "R-410A EU")!.pendingInventory).toBe(false);
  });

  it("positions without any Opening line have no projected stock, so no alert", () => {
    const r = run({ sales: [sale({ qty: 1000, date: "2027-02-10" })] });
    expect(stockAlerts(r.rfc)).toEqual([]);
  });

  it("a shortfall of less than half a kilo is not a break (round to 3 decimals)", () => {
    const r = run({
      purchases: [opening("R-134a", 10)],
      sales: [sale({ qty: 10.4, date: "2027-02-10" })],
    });
    expect(stockAlerts(r.rfc)).toEqual([]);
  });

  it("sorted by first break month, then by RFC order", () => {
    const r = run({
      purchases: [
        opening("R-410A", 1000),
        opening("R-134a", 1000),
        opening("R-1234yf", 1000, { origin: null }),
      ],
      sales: [
        sale({ product: "R-1234yf", qty: 5000, date: "2027-02-10" }),
        sale({ qty: 5000, date: "2027-05-10" }),
        sale({ product: "R-410A", qty: 5000, date: "2027-05-11" }),
      ],
    });
    expect(stockAlerts(r.rfc).map((a) => a.position)).toEqual([
      "R-1234yf",
      "R-134a EU",
      "R-410A EU",
    ]);
  });

  it("ze positions pending aerosol % do not raise alerts (their stock is unknown)", () => {
    const r = run({
      purchases: [
        opening("R-1234ze", 100, { origin: null, price: 4 }),
        opening("R-1234ze (A)", 10, { origin: null, price: 2 }),
      ],
      sales: [sale({ product: "MIX", qty: 90000, aerosolPct: null, date: "2027-02-10" })],
    });
    expect(stockAlerts(r.rfc).filter((a) => a.position.startsWith("R-1234ze"))).toEqual([]);
  });
});
