import { describe, expect, it } from "vitest";
import { closing, opening, product, purchase, rowOf, run, sale } from "./helpers";

describe("positions (derived from master data)", () => {
  it("builds positions and totals in stock order, aerosol grade next to its parent", () => {
    const r = run({});
    expect(r.rfc.rows.map((x) => x.def.key)).toEqual([
      "R-134a EU",
      "R-134a CN",
      "R-134a Total",
      "R-410A EU",
      "R-410A CN",
      "R-410A Total",
      "R-1234ze",
      "R-1234ze (A)",
      "R-1234ze Total",
      "R-1234yf",
    ]);
    expect(r.rfc.positions).toHaveLength(7);
  });

  it("is data-driven: a new stock product with split gets EU/CN positions", () => {
    const r = run({
      input: {
        products: [
          ...run({}).input.products,
          product("R-999", {
            isStock: true,
            stockOrder: 99,
            splitEuCn: true,
            recipe: { "R-999": 1 },
          }),
        ],
      },
    });
    expect(r.rfc.rows.map((x) => x.def.key).slice(-3)).toEqual([
      "R-999 EU",
      "R-999 CN",
      "R-999 Total",
    ]);
  });
});

describe("stock flow (§3.2)", () => {
  it("opening + purchases + adjustments − sales", () => {
    const r = run({
      purchases: [
        opening("R-134a", 10000),
        purchase({ qty: 4000, deliveryDate: "2027-02-10" }),
        purchase({ type: "Adjustment", qty: 100, deliveryDate: "2027-02-12", status: null }),
      ],
      sales: [
        sale({ qty: 2000, date: "2027-02-20" }),
        sale({ type: "Adjustment", qty: 50, date: "2027-02-21", status: null }),
      ],
    });
    expect(closing(r, "R-134a EU")?.slice(0, 3)).toEqual([
      10,
      10 + 4 + 0.1 - 2 - 0.05,
      10 + 4 + 0.1 - 2 - 0.05,
    ]);
    const feb = rowOf(r, "R-134a EU").months[1]!;
    expect(feb).toMatchObject({
      purchasesConfirmed: 4,
      adjustmentsIn: 0.1,
      salesConfirmed: 2,
      adjustmentsOut: 0.05,
      opening: 10,
    });
  });

  it("splits confirmed vs forecast flows and reports reclaimed sales", () => {
    const r = run(
      {
        purchases: [
          opening("R-134a", 0),
          purchase({ qty: 1000, status: "Forecast", deliveryDate: "2027-05-10" }),
        ],
        sales: [
          sale({ qty: 300, reclaimed: true, date: "2027-05-10" }),
          sale({ qty: 200, status: "Forecast", date: "2027-06-10" }),
        ],
      },
      "2027-01-01",
    );
    const may = rowOf(r, "R-134a EU").months[4]!;
    expect(may).toMatchObject({
      purchasesForecast: 1,
      purchasesConfirmed: 0,
      salesConfirmed: 0.3,
      reclaimedSales: 0.3,
    });
    expect(rowOf(r, "R-134a EU").months[5]!.salesForecast).toBe(0.2);
  });

  it("only Opening lines dated at opening_date count (a later year's Opening is ignored)", () => {
    const r = run({
      purchases: [opening("R-134a", 1000), opening("R-134a", 9000, { deliveryDate: "2028-01-01" })],
    });
    expect(closing(r, "R-134a EU")![0]).toBe(1);
  });

  it("totals sum their positions and are null if one is null", () => {
    const r = run({
      purchases: [opening("R-134a", 1000), opening("R-134a", 2000, { origin: "CN" })],
    });
    expect(closing(r, "R-134a Total")![0]).toBe(3);
    const r2 = run({ purchases: [opening("R-1234ze", 1000)] });
    expect(closing(r2, "R-1234ze Total")![0]).toBeNull(); // aerosol opening missing
  });
});

describe("WAC (§3.3)", () => {
  it("opening WAC, then weighted with purchases of the month", () => {
    const r = run({
      purchases: [
        opening("R-134a", 10000, { price: 2 }),
        purchase({ qty: 10000, price: 4, deliveryDate: "2027-02-10" }),
      ],
    });
    const m = rowOf(r, "R-134a EU").months;
    expect(rowOf(r, "R-134a EU").wacOpen).toBe(2);
    expect(m[0]!.wac).toBe(2);
    expect(m[1]!.wac).toBeCloseTo((10 * 2 + 40) / 20); // (10 t × 2 + 10 t × 4) / 20 t = 3
    expect(m[1]!.wac).toBe(3);
    expect(m[2]!.wac).toBe(3);
    expect(m[1]!.stockValue).toBeCloseTo(20 * 3);
  });

  it("negative stock does not weigh in (base = max(opening, 0))", () => {
    const r = run({
      purchases: [
        opening("R-134a", 1000, { price: 2 }),
        purchase({ qty: 1000, price: 6, deliveryDate: "2027-03-10" }),
      ],
      sales: [sale({ qty: 3000, date: "2027-02-10" })],
    });
    const m = rowOf(r, "R-134a EU").months;
    expect(m[1]!.closing).toBe(-2);
    expect(m[2]!.opening).toBe(-2);
    expect(m[2]!.wac).toBe(6); // base 0 → pv / pk
  });

  it("an Adjustment with a price fixes the WAC of its month and the next months continue from it", () => {
    const r = run({
      purchases: [
        opening("R-134a", 10000, { price: 2 }),
        purchase({
          type: "Adjustment",
          qty: 5000,
          price: 5,
          status: null,
          deliveryDate: "2027-02-10",
        }),
      ],
    });
    const m = rowOf(r, "R-134a EU").months;
    expect(m[0]!.wac).toBe(2);
    expect(m[1]!.adjustmentsIn).toBe(5);
    expect(m[1]!.closing).toBe(15);
    expect(m[1]!.wac).toBe(5); // fixed, not weighted
    expect(m[2]!.wac).toBe(5); // the following months start from it
    expect(m[1]!.stockValue).toBeCloseTo(15 * 5);
  });

  it("an Adjustment without price leaves the WAC untouched", () => {
    const r = run({
      purchases: [
        opening("R-134a", 10000, { price: 2 }),
        purchase({
          type: "Adjustment",
          qty: 5000,
          price: null,
          status: null,
          deliveryDate: "2027-02-10",
        }),
      ],
    });
    expect(rowOf(r, "R-134a EU").months.every((x) => x.wac === 2)).toBe(true);
  });

  it("a negative Adjustment lowers the stock; qty 0 only changes the WAC", () => {
    const r = run({
      purchases: [
        opening("R-134a", 10000, { price: 2 }),
        purchase({
          type: "Adjustment",
          qty: -3000,
          price: null,
          status: null,
          deliveryDate: "2027-02-10",
        }),
        purchase({
          type: "Adjustment",
          qty: 0,
          price: 7,
          status: null,
          deliveryDate: "2027-03-10",
        }),
      ],
    });
    const m = rowOf(r, "R-134a EU").months;
    expect(m[1]!.closing).toBe(7);
    expect(m[2]!.closing).toBe(7);
    expect(m[1]!.wac).toBe(2);
    expect(m[2]!.wac).toBe(7);
    expect(m[3]!.wac).toBe(7);
  });

  it("no purchases in the month keeps the previous WAC", () => {
    const r = run({ purchases: [opening("R-134a", 1000, { price: 2 })] });
    expect(rowOf(r, "R-134a EU").months.every((x) => x.wac === 2)).toBe(true);
  });

  it("previous WAC null: WAC = pv / pk if there are purchases, else null", () => {
    const r = run({
      purchases: [
        opening("R-134a", 0),
        purchase({ qty: 2000, price: 5, deliveryDate: "2027-04-10" }),
      ],
    });
    const m = rowOf(r, "R-134a EU").months;
    expect(m[0]!.wac).toBeNull();
    expect(m[3]!.wac).toBe(5);
  });

  it("a purchase with kg > 0 and no price makes the month 'Pending cost'", () => {
    const r = run({
      purchases: [
        opening("R-134a", 1000, { price: 2 }),
        purchase({ qty: 1000, price: null, deliveryDate: "2027-02-10" }),
      ],
    });
    const feb = rowOf(r, "R-134a EU").months[1]!;
    expect(feb.wac).toBeNull();
    expect(feb.stockValue).toBeNull();
    expect(feb.status).toBe("Pending cost");
  });

  it("opening WAC is null when an Opening line with kg > 0 has no price", () => {
    const r = run({ purchases: [opening("R-134a", 1000, { price: null })] });
    expect(rowOf(r, "R-134a EU").wacOpen).toBeNull();
  });

  it("pipeline purchases do not contribute to the WAC", () => {
    const r = run({
      purchases: [
        opening("R-134a", 1000, { price: 2 }),
        purchase({ qty: 1000, price: 100, status: "Quotation", deliveryDate: "2027-02-10" }),
      ],
    });
    expect(rowOf(r, "R-134a EU").months[1]!.wac).toBe(2);
  });
});

describe("status and summary (§3.4)", () => {
  it("Pending opening stock when the position has no numeric Opening", () => {
    const r = run({});
    expect(rowOf(r, "R-134a EU").months[0]!.status).toBe("Pending opening stock");
    expect(closing(r, "R-134a EU")![0]).toBeNull();
  });

  it("an all-zero Opening is pending inventory but the flow still computes", () => {
    const r = run({
      purchases: [opening("R-134a", 0)],
      sales: [sale({ qty: 1000, date: "2027-01-10" })],
    });
    const row = rowOf(r, "R-134a EU");
    expect(row.openingPendingInventory).toBe(true);
    expect(row.months[0]!.closing).toBe(-1);
    expect(row.months[0]!.status).toBe("Pending opening stock");
    expect(row.summary.firstBreakMonth).toBe("2027-01-01"); // still counts as a break
  });

  it("BREAK vs OK uses round(closing, 3)", () => {
    const r = run({
      purchases: [opening("R-134a", 10)],
      sales: [sale({ qty: 10.4, date: "2027-02-10" }), sale({ qty: 1, date: "2027-04-10" })],
    });
    const m = rowOf(r, "R-134a EU").months;
    expect(m[1]!.closing).toBeCloseTo(-0.0004); // −0.4 kg → rounds to −0.000 → OK
    expect(m[1]!.status).toBe("OK");
    expect(m[3]!.status).toBe("BREAK");
  });

  it("summary: first break month, minimum and month of minimum", () => {
    const r = run({
      purchases: [opening("R-134a", 5000), purchase({ qty: 20000, deliveryDate: "2027-06-10" })],
      sales: [sale({ qty: 8000, date: "2027-03-10" })],
    });
    expect(rowOf(r, "R-134a EU").summary).toEqual({
      firstBreakMonth: "2027-03-01",
      minStock: -3,
      minMonth: "2027-03-01",
    });
    const ok = rowOf(run({ purchases: [opening("R-134a", 5000)] }), "R-134a EU").summary;
    expect(ok).toEqual({ firstBreakMonth: null, minStock: 5, minMonth: "2027-01-01" });
  });

  it("Pending aerosol %: positions of ze are null from the first sale with an invalid aerosol %", () => {
    const r = run({
      purchases: [
        opening("R-1234ze", 1000, { price: 4 }),
        opening("R-1234ze (A)", 100, { price: 2 }),
      ],
      sales: [sale({ product: "MIX", qty: 1000, aerosolPct: null, date: "2027-04-10" })],
    });
    const ze = rowOf(r, "R-1234ze").months;
    expect(ze.slice(0, 3).map((m) => m.closing)).toEqual([1, 1, 1]);
    expect(ze[3]!.closing).toBeNull();
    expect(ze[3]!.status).toBe("Pending aerosol %");
    expect(ze[11]!.closing).toBeNull();
    expect(rowOf(r, "R-1234ze (A)").months[3]!.status).toBe("Pending aerosol %");
  });
});
