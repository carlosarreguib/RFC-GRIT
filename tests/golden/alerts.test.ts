import { describe, expect, it } from "vitest";
import { stockAlerts } from "@/engine";
import { engineResult, hasGoldenData } from "./load";

describe.skipIf(!hasGoldenData)("stock alerts with the real data (DOMAIN_RULES §10)", () => {
  it("the four positions with a forecast break, all pending inventory (their Opening lines have 0 kg)", async () => {
    const r = await engineResult(false);
    const a = stockAlerts(r.rfc);
    expect(a.map((x) => [x.position, x.firstBreakMonth, x.minStock])).toEqual([
      ["R-134a EU", "2027-01-01", -18.5],
      ["R-410A EU", "2027-03-01", expect.closeTo(-10.8, 9)],
      ["R-410A CN", "2027-03-01", expect.closeTo(-7.2, 9)],
      ["R-513A", "2027-08-01", expect.closeTo(-0.165, 9)],
    ]);
    expect(a.every((x) => x.pendingInventory)).toBe(true);
    // same count as the Dashboard KPI "Posiciones con rotura"
    expect(a).toHaveLength(4);
  });
});
