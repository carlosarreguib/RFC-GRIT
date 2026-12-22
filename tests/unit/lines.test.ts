import { describe, expect, it } from "vitest";
import { opening, purchase, run, sale } from "./helpers";

describe("R1/R2 – effective probability and basis", () => {
  it("manual probability wins over the status probability; no status = 0", () => {
    const r = run({
      sales: [
        sale({ status: "Quotation", prob: 0.9 }),
        sale({ status: "Quotation" }),
        sale({ status: null }),
      ],
    });
    expect(r.sales.map((l) => l.effProb)).toEqual([0.9, 0.3, 0]);
  });

  it("pipeline lines become Confirmed at or above the threshold (0.60)", () => {
    const r = run({
      sales: [
        sale({ status: "Agreement" }), // 0.70 ≥ 0.60
        sale({ status: "Quotation" }), // 0.30
        sale({ status: "Quotation", prob: 0.6 }), // exactly at the threshold
        sale({ type: "Adjustment", status: "Agreement" }),
      ],
    });
    expect(r.sales.map((l) => l.basis)).toEqual([
      "Confirmed",
      "Pipeline",
      "Confirmed",
      "Adjustment",
    ]);
    expect(r.sales[0]!.countedKg).toBe(500);
    expect(r.sales[1]!.countedKg).toBe(0);
  });

  it("threshold null disables the promotion", () => {
    const r = run({
      sales: [sale({ status: "Agreement" })],
      input: { settings: { openingDate: "2027-01-01", pipelineThreshold: null, quotas: {} } },
    });
    expect(r.sales[0]!.basis).toBe("Pipeline");
  });

  it("Opening and Adjustment basis come from the type; Lost counts 0", () => {
    const r = run({
      purchases: [
        opening("R-134a", 5),
        purchase({ type: "Adjustment", status: null }),
        purchase({ status: "Lost" }),
      ],
    });
    expect(r.purchases.map((l) => l.basis)).toEqual(["Opening", "Adjustment", "Lost"]);
    expect(r.purchases.map((l) => l.countedKg)).toEqual([5, 1000, 0]);
  });
});

describe("R4 – amounts", () => {
  it("amount only for Purchase/Opening (purchases) and Sale (sales)", () => {
    const r = run({
      purchases: [
        purchase(),
        purchase({ type: "Adjustment" }),
        opening("R-134a", 10, { price: 3 }),
      ],
      sales: [sale(), sale({ type: "Adjustment" })],
    });
    expect(r.purchases.map((l) => l.amount)).toEqual([10000, 0, 30]);
    expect(r.sales.map((l) => l.amount)).toEqual([10000, 0]);
    expect(r.sales[0]!.weightedAmount).toBe(10000);
  });
});

describe("R5 – counted kg and forecast consumption", () => {
  const fc = (qty: number, extra = {}) => sale({ status: "Forecast", qty, price: 10, ...extra });

  it("a forecast is a budget consumed by confirmed sales of the same product + channel + month", () => {
    const r = run({ sales: [fc(1000), sale({ qty: 400, status: "Delivered" })] });
    expect(r.sales[0]!.countedKg).toBe(600);
    expect(r.sales[0]!.countedAmount).toBe(6000);
  });

  it("two forecasts share the remaining budget proportionally", () => {
    const r = run({ sales: [fc(600), fc(400), sale({ qty: 500 })] });
    // F = 1000, C = 500 → each counts qty × 500/1000
    expect(r.sales.slice(0, 2).map((l) => l.countedKg)).toEqual([300, 200]);
  });

  it("never goes below zero when confirmed sales exceed the forecast", () => {
    const r = run({ sales: [fc(100), sale({ qty: 400 })] });
    expect(r.sales[0]!.countedKg).toBe(0);
  });

  it("does not mix channels, products or months", () => {
    const r = run({
      sales: [
        fc(1000),
        sale({ qty: 400, market: "EU" }), // other channel
        sale({ qty: 400, product: "R-410A" }), // other product
        sale({ qty: 400, date: "2027-04-10" }), // other month
      ],
    });
    expect(r.sales[0]!.countedKg).toBe(1000);
  });

  it("the line's own channel overrides the market's", () => {
    const r = run({
      sales: [
        fc(1000),
        sale({ qty: 400, channel: "Distribution" }), // ES/PT market sold as Distribution
        sale({ qty: 300, market: "EU", channel: "Integration" }),
      ],
    });
    expect(r.sales.map((l) => l.channel)).toEqual(["Integration", "Distribution", "Integration"]);
    // only the EU line sold as Integration consumes the Integration forecast
    expect(r.sales[0]!.countedKg).toBe(700);
  });

  it("expired forecasts (month before currentMonth) count 0", () => {
    const r = run(
      { sales: [fc(1000, { date: "2027-02-10" }), fc(1000, { date: "2027-03-10" })] },
      "2027-03-01",
    );
    expect(r.sales.map((l) => l.countedKg)).toEqual([0, 1000]);
  });

  it("purchase forecasts are keyed by product + origin + month", () => {
    const f = (origin: "EU" | "CN") => purchase({ status: "Forecast", qty: 1000, origin });
    const r = run({ purchases: [f("EU"), f("CN"), purchase({ qty: 300, origin: "EU" })] });
    expect(r.purchases.map((l) => l.countedKg)).toEqual([700, 1000, 300]);
  });

  it("Adjustment lines consume the forecast (business decision 2026-12-11) – can be switched off", () => {
    const data = {
      sales: [fc(1000), sale({ type: "Adjustment", qty: 250, status: null })],
    };
    expect(run(data, "2027-03-01", true).sales[0]!.countedKg).toBe(750);
    expect(run(data, "2027-03-01", false).sales[0]!.countedKg).toBe(1000);
  });

  it("pipeline lines promoted to Confirmed consume the forecast too", () => {
    const r = run({ sales: [fc(1000), sale({ qty: 300, status: "Agreement" })] });
    expect(r.sales[0]!.countedKg).toBe(700);
  });

  it("Opening lines do not consume forecasts", () => {
    const r = run(
      {
        purchases: [
          purchase({ status: "Forecast", qty: 1000, deliveryDate: "2027-01-15" }),
          opening("R-134a", 400),
        ],
      },
      "2027-01-01",
    );
    expect(r.purchases[0]!.countedKg).toBe(1000);
  });
});

describe("R6 – purchase positions", () => {
  it("splits into EU/CN positions by origin and by recipe share", () => {
    const r = run({
      purchases: [
        purchase({ product: "R-134a", origin: "CN", qty: 1000 }),
        purchase({ product: "MIX", origin: "EU", qty: 1000, price: 5 }),
      ],
    });
    expect(r.purchases[0]!.positions).toEqual({ "R-134a CN": 1000 });
    expect(r.purchases[1]!.positions).toEqual({ "R-134a EU": 500, "R-1234ze": 200 });
  });

  it("ze: refrigerant product → R-1234ze, aerosol product → R-1234ze (A); origin optional", () => {
    const r = run({
      purchases: [
        purchase({ product: "R-1234ze", origin: null, qty: 100 }),
        purchase({ product: "R-1234ze (A)", origin: null, qty: 50 }),
      ],
    });
    expect(r.purchases[0]!.positions).toEqual({ "R-1234ze": 100 });
    expect(r.purchases[1]!.positions).toEqual({ "R-1234ze (A)": 50 });
  });

  it("Opening with empty qty is pending (null), not 0", () => {
    const r = run({ purchases: [opening("R-1234ze", null), opening("R-1234yf", null)] });
    expect(r.purchases[0]!.positions).toEqual({ "R-1234ze": null });
    expect(r.purchases[1]!.positions).toEqual({ "R-1234yf": null });
  });
});

describe("R7/R8 – sales positions, ze and origin", () => {
  it("uses the % EU of the line, or the component default when empty", () => {
    const r = run({
      sales: [
        sale({ product: "R-134a", qty: 1000, euPct: { "R-134a": 0.25 } }),
        sale({ product: "R-134a", qty: 1000 }), // default 1 → all EU
      ],
    });
    expect(r.sales[0]!.positions).toEqual({ "R-134a EU": 250, "R-134a CN": 750 });
    expect(r.sales[0]!.salesOrigin).toBe("Mixed");
    expect(r.sales[1]!.positions).toEqual({ "R-134a EU": 1000, "R-134a CN": 0 });
    expect(r.sales[1]!.salesOrigin).toBe("EU");
  });

  it("sales origin: CN when 0 % EU, n/a without split components", () => {
    const r = run({
      sales: [sale({ qty: 10, euPct: { "R-134a": 0 } }), sale({ product: "R-1234yf", qty: 10 })],
    });
    expect(r.sales.map((l) => l.salesOrigin)).toEqual(["CN", "n/a"]);
  });

  it("ze: R-1234ze product is refrigerant, R-1234ze (A) is aerosol", () => {
    const r = run({
      sales: [sale({ product: "R-1234ze", qty: 100 }), sale({ product: "R-1234ze (A)", qty: 100 })],
    });
    expect(r.sales[0]!.positions).toEqual({ "R-1234ze": 100, "R-1234ze (A)": 0 });
    expect(r.sales[1]!.positions).toEqual({ "R-1234ze": 0, "R-1234ze (A)": 100 });
  });

  it("ze mixture uses the aerosol % of the line", () => {
    const r = run({ sales: [sale({ product: "MIX", qty: 1000, aerosolPct: 0.25 })] });
    expect(r.sales[0]!.positions["R-1234ze"]).toBeCloseTo(150); // 1000 × 0.2 × 0.75
    expect(r.sales[0]!.positions["R-1234ze (A)"]).toBeCloseTo(50);
    expect(r.sales[0]!.zeValid).toBe(true);
  });

  it("ze mixture with an invalid or missing aerosol % is pending (null)", () => {
    const r = run({
      sales: [
        sale({ product: "MIX", aerosolPct: null }),
        sale({ product: "MIX", aerosolPct: 1.5 }),
      ],
    });
    for (const l of r.sales) {
      expect(l.zeValid).toBe(false);
      expect(l.positions["R-1234ze"]).toBeNull();
      expect(l.positions["R-1234ze (A)"]).toBeNull();
    }
  });
});

describe("R9 – CO2 equivalent and quota", () => {
  it("quota counts only Purchase lines from CN, using counted kg; tco2eq uses qty", () => {
    const r = run({
      purchases: [
        purchase({ origin: "CN", qty: 1000 }),
        purchase({ origin: "EU", qty: 1000 }),
        purchase({ origin: "CN", qty: 1000, status: "Lost" }),
        purchase({ type: "Adjustment", origin: "CN", qty: 1000 }),
      ],
    });
    expect(r.purchases.map((l) => l.quotaTco2eq)).toEqual([1430, 0, 0, 0]);
    expect(r.purchases.map((l) => l.tco2eq)).toEqual([1430, 1430, 1430, 1430]);
  });
});
