import { describe, expect, it } from "vitest";
import {
  addMonths,
  dashboard,
  purchaseForecast,
  quotaTable,
  resolveCurrentMonth,
  rfcMonths,
  salesForecast,
  todayInBusinessZone,
  validatePurchase,
  validateSale,
} from "@/engine";
import { opening, purchase, run, sale } from "./helpers";

const dash = (r: ReturnType<typeof run>, f = {}) =>
  dashboard(
    {
      movements: r.movements,
      rfc: r.rfc,
      settings: r.input.settings,
      currentMonth: r.currentMonth,
    },
    f,
  );

describe("dates", () => {
  it("currentMonth: override wins, otherwise the month of today", () => {
    expect(resolveCurrentMonth(null, "2026-12-11")).toBe("2026-12-01");
    expect(resolveCurrentMonth("2027-05-20", "2026-12-11")).toBe("2027-05-01");
  });
  it("business-zone today uses Europe/Madrid", () => {
    expect(todayInBusinessZone(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });
  it("RFC months and month arithmetic", () => {
    expect(rfcMonths("2027-01-01")[11]).toBe("2027-12-01");
    expect(addMonths("2026-11-01", 3)).toBe("2027-02-01");
    expect(addMonths("2027-01-01", -1)).toBe("2026-12-01");
  });
});

describe("movements and Dashboard KPIs", () => {
  const r = run({
    purchases: [
      opening("R-134a", 50000, { price: 2 }),
      purchase({ qty: 1000, price: 10, origin: "CN", deliveryDate: "2027-03-10" }),
    ],
    sales: [
      sale({ qty: 400, price: 20, date: "2027-03-10", customer: "A" }),
      sale({
        qty: 100,
        price: 30,
        date: "2027-03-12",
        customer: "B",
        status: "Quotation",
        market: "EU",
      }),
      sale({ qty: 200, price: 10, date: "2027-04-12", customer: "A", status: "Lost" }),
      sale({ qty: 50, price: 20, date: "2027-04-15", customer: "A", reclaimed: true }),
    ],
  });
  const d = dash(r, { year: 2027 });

  it("lists every line sorted by date with unified types", () => {
    expect(r.movements.map((m) => m.type)).toEqual([
      "Opening",
      "Purchase",
      "Sale",
      "Sale",
      "Sale",
      "Sale",
    ]);
    expect(r.movements.map((m) => m.date)).toEqual([...r.movements.map((m) => m.date)].sort());
  });

  it("KPIs", () => {
    expect(d.kpis.countedSalesT).toBeCloseTo(0.45);
    expect(d.kpis.countedSalesKEur).toBeCloseTo(9);
    expect(d.kpis.countedPurchasesT).toBe(1);
    expect(d.kpis.grossOfferedKEur).toBeCloseTo((8000 + 3000 + 2000 + 1000) / 1000);
    expect(d.kpis.weightedPipelineKEur).toBeCloseTo((3000 * 0.3) / 1000);
    expect(d.kpis.conversion).toBeCloseTo(2 / 3); // 2 confirmed (Delivered) vs 1 Lost
    expect(d.kpis.reclaimedSalesT).toBeCloseTo(0.05);
    expect(d.kpis.avgSalesPrice).toBeCloseTo(9000 / 450);
    expect(d.kpis.lines).toBe(6);
  });

  it("margin KPIs only use sales with margin", () => {
    expect(d.kpis.salesWithMargin).toBe(2);
    expect(d.kpis.marginKEur).toBeCloseTo((400 * 18 + 50 * 18) / 1000); // EU 2 €/kg WAC → (20−2)·kg
    expect(d.kpis.marginPct).toBeCloseTo((450 * 18) / 9000);
  });

  it("top customers aggregate counted sales and label empty customers", () => {
    const r2 = run({
      sales: [
        sale({ customer: null, qty: 10, price: 1 }),
        sale({ customer: "Z", qty: 20, price: 1 }),
      ],
    });
    expect(dash(r2).topCustomers.map((t) => t.customer)).toEqual(["Z", "(sin cliente)"]);
  });

  it("filters: mask_all vs mask_no_date; status Counted / Confirmed / concrete", () => {
    const f = dash(r, { year: 2027, month: 3 });
    expect(f.kpis.lines).toBe(3); // purchase + 2 sales of March (Opening is January)
    expect(f.salesVsPurchases[3]!.salesT).toBeCloseTo(0.05); // charts use mask_no_date: April still shows
    expect(dash(r, { status: "Counted" }).kpis.lines).toBe(
      r.movements.filter((m) => m.countedKg !== 0).length,
    );
    expect(dash(r, { status: "Lost" }).kpis.lines).toBe(1);
    expect(dash(r, { channel: "Distribution" }).kpis.lines).toBe(1);
    expect(dash(r, { minPrice: 25 }).kpis.lines).toBe(1);
  });

  it("chart year defaults to the year of currentMonth", () => {
    expect(dash(r).chartYear).toBe(2027);
  });
});

describe("quota table (§5.5)", () => {
  it("actual = confirmed CN purchases, planned = confirmed + counted forecast; cumulative and % used", () => {
    const r = run(
      {
        purchases: [
          purchase({ origin: "CN", qty: 1000, deliveryDate: "2026-02-10" }), // 1 430 tCO2eq confirmed
          purchase({ origin: "CN", qty: 2000, status: "Forecast", deliveryDate: "2026-12-10" }), // 2 860 forecast
          purchase({ origin: "EU", qty: 5000, deliveryDate: "2026-02-10" }),
        ],
      },
      "2026-06-01",
    );
    const q = quotaTable(r.movements, 2026, r.input.settings);
    expect(q.months[1]).toMatchObject({ actual: 1430, planned: 1430, cumulative: 1430 });
    expect(q.months[11]).toMatchObject({ actual: 0, planned: 2860, cumulative: 4290 });
    expect(q.remaining).toBe(100000 - 4290);
    expect(q.pctUsed).toBeCloseTo(0.0429);
    expect(quotaTable(r.movements, 2025, r.input.settings).remaining).toBeNull(); // no quota set
  });
});

describe("Purchase / Sales Forecast", () => {
  const r = run(
    {
      purchases: [
        purchase({ origin: "EU", qty: 1000, deliveryDate: "2027-01-10" }),
        purchase({ origin: "CN", qty: 2000, deliveryDate: "2027-01-12" }),
        purchase({ product: "R-1234ze", origin: null, qty: 300, deliveryDate: "2027-01-15" }),
        purchase({ origin: "CN", qty: 700, status: "Forecast", deliveryDate: "2027-04-10" }),
      ],
      sales: [
        sale({ qty: 100, date: "2027-01-10", market: "ES/PT" }),
        sale({ qty: 200, date: "2027-01-11", market: "EU" }),
        sale({ qty: 50, date: "2027-01-12", market: "ES/PT", reclaimed: true }),
      ],
    },
    "2027-01-01",
  );

  it("origin rows exclude ze, Total includes everything", () => {
    const f = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2027,
    });
    expect(f.byOrigin.EU.months[0]).toBe(1000);
    expect(f.byOrigin.CN.months[0]).toBe(2000);
    expect(f.byOrigin.Total.months[0]).toBe(3300);
    expect(f.byOrigin.Total.total).toBe(4000);
  });

  it("views: confirmed only / forecast only", () => {
    const base = { year: 2027 };
    const conf = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      ...base,
      view: "Confirmed only",
    });
    const fc = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      ...base,
      view: "Forecast only",
    });
    expect(conf.byOrigin.Total.total).toBe(3300);
    expect(fc.byOrigin.Total.total).toBe(700);
  });

  it("with Origin ≠ All the Total is that origin including ze", () => {
    const f = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2027,
      origin: "CN",
    });
    expect(f.byOrigin.Total.total).toBe(2700);
  });

  it("calendar by product with tCO2eq, ordered by category then name", () => {
    const f = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
      year: 2027,
    });
    expect(f.calendar.map((c) => c.label)).toEqual(["R-134a", "R-1234ze"]); // HFC before HFO
    expect(f.calendar[0]!.tco2eq).toBeCloseTo((3700 * 1430) / 1000);
  });

  it("sales by channel computes Integration correctly in January (Excel deviation §9.1)", () => {
    const s = salesForecast(r.movements, { year: 2027 });
    expect(s.byChannel.Integration.months[0]).toBe(150);
    expect(s.byChannel.Distribution.months[0]).toBe(200);
    expect(s.byChannel.Total.months[0]).toBe(350);
    expect(s.byChannel.Reclaimed.months[0]).toBe(50);
  });

  it("sales calendar separates reclaimed product keys", () => {
    const s = salesForecast(r.movements, { year: 2027 });
    expect(s.calendar.map((c) => c.label)).toEqual(["R-134a", "R-134a (Rec.)"]);
  });
});

describe("validation and data quality (§8, §5.6)", () => {
  const ctx = () => run({}).ctx;

  it("purchase: Purchase needs supplier, price and status; Opening may have empty qty", () => {
    const c = ctx();
    expect(
      validatePurchase(purchase({ supplier: null, price: null, status: null }), c)
        .map((i) => i.field)
        .sort(),
    ).toEqual(["price", "status", "supplier"]);
    expect(validatePurchase(opening("R-134a", null), c)).toEqual([]);
    expect(validatePurchase(purchase({ qty: null }), c)).toEqual([
      { field: "qty", code: "required" },
    ]);
  });

  it("purchase: origin is required except for ze; ze Opening needs a price", () => {
    const c = ctx();
    expect(validatePurchase(purchase({ origin: null }), c)).toEqual([
      { field: "origin", code: "required" },
    ]);
    expect(validatePurchase(purchase({ product: "R-1234ze", origin: null }), c)).toEqual([]);
    expect(validatePurchase(opening("R-1234ze", 5, { price: null, origin: null }), c)).toEqual([
      { field: "price", code: "required" },
    ]);
  });

  it("sale: aerosol % required for ze mixtures only; customer/price not for forecasts or adjustments", () => {
    const c = ctx();
    expect(validateSale(sale({ product: "MIX", aerosolPct: null }), c)).toEqual([
      { field: "aerosolPct", code: "required" },
    ]);
    expect(validateSale(sale({ product: "R-1234ze" }), c)).toEqual([]);
    expect(validateSale(sale({ status: "Forecast", customer: null, price: null }), c)).toEqual([]);
    expect(
      validateSale(sale({ type: "Adjustment", status: null, customer: null, price: null }), c),
    ).toEqual([]);
    expect(validateSale(sale({ customer: null }), c)).toEqual([
      { field: "customer", code: "required" },
    ]);
  });

  it("ranges: qty > 0, price ≥ 0, percentages 0–1, dates 2020–2040", () => {
    const c = ctx();
    const fields = (issues: Array<{ field: string }>) => issues.map((i) => i.field).sort();
    expect(
      fields(
        validateSale(sale({ qty: 0, price: -1, prob: 1.5, aerosolPct: 2, date: "2019-12-31" }), c),
      ),
    ).toEqual(["aerosolPct", "date", "price", "prob", "qty"]);
    expect(validatePurchase(purchase({ deliveryDate: "2041-01-01" }), c)).toEqual([
      { field: "deliveryDate", code: "range" },
    ]);
  });

  it("quality report counts lines with empty mandatory fields and recipes ≠ 100 %", () => {
    const r = run({
      purchases: [purchase({ supplier: null })],
      sales: [sale({ market: null }), sale()],
      input: {
        products: [
          ...run({}).input.products,
          { ...run({}).input.products[0]!, name: "BAD", recipe: { "R-134a": 0.7, "R-410A": 0.5 } },
        ],
      },
    });
    expect(r.quality).toMatchObject({ totalLinesToReview: 2 });
    expect(r.quality.productsRecipeNot100).toEqual(["BAD"]);
  });
});
