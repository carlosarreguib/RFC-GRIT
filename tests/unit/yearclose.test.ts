import { describe, expect, it } from "vitest";
import { closeProposal, closeReview, runEngine } from "@/engine";
import { BASE_INPUT, closing, opening, purchase, rowOf, run, sale } from "./helpers";

const data = () => ({
  purchases: [
    opening("R-134a", 10000, { price: 5 }),
    opening("R-134a", 0, { origin: "CN" }),
    opening("R-1234ze", 2000, { price: 8, origin: "EU" }),
    purchase({ qty: 10000, deliveryDate: "2027-04-10", price: 7 }),
  ],
  sales: [sale({ qty: 4000, date: "2027-05-10" })],
});

describe("closeProposal (year close, step 2)", () => {
  it("proposes closing stock (kg) and WAC of December per position, and the new opening date", () => {
    const r = run(data());
    const p = closeProposal(r);
    expect(p.year).toBe(2027);
    expect(p.newYear).toBe(2028);
    expect(p.newOpeningDate).toBe("2028-01-01");
    expect(p.lastMonth).toBe("2027-12-01");
    const eu = p.items.find((i) => i.position === "R-134a EU")!;
    // 10 t opening + 10 t purchased − 4 t sold
    expect(eu.kg).toBeCloseTo(16000, 6);
    expect(eu).toMatchObject({ product: "R-134a", origin: "EU", negative: false, pending: false });
    expect(eu.cost).toBeCloseTo(rowOf(r, "R-134a EU").months[11]!.wac!, 9);
    expect(p.items.find((i) => i.position === "R-134a CN")).toMatchObject({
      origin: "CN",
      kg: 0,
    });
  });

  it("one item per position (no Totals); the aerosol position uses the aerosol grade product", () => {
    const p = closeProposal(run(data()));
    expect(p.items.map((i) => i.position)).toEqual(run(data()).rfc.positions.map((x) => x.key));
    const aerosol = p.items.find((i) => i.position === "R-1234ze (A)")!;
    expect(aerosol.product).toBe("R-1234ze (A)");
    expect(p.items.find((i) => i.position === "R-1234ze")!.product).toBe("R-1234ze");
  });

  it("negative stock is proposed as 0 kg and flagged", () => {
    const r = run({
      purchases: [opening("R-134a", 1000, { price: 5 })],
      sales: [sale({ qty: 3000, date: "2027-02-10" })],
    });
    expect(closeProposal(r).items.find((i) => i.position === "R-134a EU")).toMatchObject({
      kg: 0,
      negative: true,
    });
  });

  it("a position without opening stock is flagged as pending and proposed as 0", () => {
    const r = run({ purchases: [], sales: [] });
    expect(closeProposal(r).items.every((i) => i.pending && i.kg === 0)).toBe(true);
  });
});

describe("year close end to end (engine)", () => {
  it("the new year starts with the confirmed stocks and the old year does not change", () => {
    const before = run(data());
    const proposal = closeProposal(before);
    // the admin adjusts one position (real inventory) and keeps the rest
    const confirmed = proposal.items.map((i) =>
      i.position === "R-134a EU" ? { ...i, kg: 15000, cost: 6.5 } : i,
    );
    const newOpenings = confirmed.map((i) =>
      opening(i.product, i.kg, {
        origin: i.origin,
        price: i.cost,
        deliveryDate: proposal.newOpeningDate,
      }),
    );
    const after = runEngine(
      {
        ...BASE_INPUT,
        settings: { ...BASE_INPUT.settings, openingDate: proposal.newOpeningDate },
        purchases: [...data().purchases, ...newOpenings],
        sales: data().sales,
      },
      { currentMonth: "2028-01-01", adjustmentsConsumeForecast: true },
    );
    const eu = rowOf(after, "R-134a EU");
    expect(after.rfc.months[0]).toBe("2028-01-01");
    expect(eu.months[0]!.opening).toBeCloseTo(15, 9);
    expect(eu.wacOpen).toBeCloseTo(6.5, 9);
    expect(rowOf(after, "R-1234ze").months[0]!.opening).toBeCloseTo(
      closing(before, "R-1234ze")[11]!,
      9,
    );

    // history unchanged: every 2027 line computes exactly the same
    const a = new Map(before.purchases.map((l) => [l.id, l.countedKg]));
    for (const l of after.purchases) if (a.has(l.id)) expect(l.countedKg).toBe(a.get(l.id));
    expect(after.sales.map((l) => l.countedKg)).toEqual(before.sales.map((l) => l.countedKg));
  });
});

describe("closeReview (year close, step 1)", () => {
  it("counts stale lines, pending openings, missing quota and already existing openings", () => {
    const r = run(
      {
        purchases: [
          opening("R-134a", 0),
          purchase({ deliveryDate: "2027-02-10", status: "Quotation" }), // stale pipeline
          purchase({ deliveryDate: "2027-03-20", status: "Forecast" }), // current month: not stale
          purchase({ deliveryDate: "2027-01-20", status: "Delivered" }),
          opening("R-134a", 5, { deliveryDate: "2028-01-01" }),
        ],
        sales: [sale({ date: "2027-01-15", status: "Request" })],
      },
      "2027-03-01",
    );
    const rv = closeReview(r, "2028-01-01");
    expect(rv.stalePurchases).toBe(1);
    expect(rv.staleSales).toBe(1);
    expect(rv.pendingOpenings).toContain("R-134a EU");
    expect(rv.quotaMissing).toBe(true);
    expect(rv.openingsAlreadyExist).toBe(1);
  });

  it("quota informed → not missing", () => {
    const r = run({
      input: { settings: { ...BASE_INPUT.settings, quotas: { 2028: 5000 } } },
    });
    expect(closeReview(r, "2028-01-01").quotaMissing).toBe(false);
  });
});
