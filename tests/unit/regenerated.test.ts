import { describe, expect, it } from "vitest";
import { productKey } from "@/engine";
import { isRegenerated, withProduct } from "@/lib/data/regenerated";

describe("regenerated products (R-xxx Reg)", () => {
  it("are recognised by the name suffix", () => {
    expect(isRegenerated("R-404A Reg")).toBe(true);
    expect(isRegenerated("R-404A")).toBe(false);
    expect(isRegenerated("R-1234ze (A)")).toBe(false);
    expect(isRegenerated(null)).toBe(false);
  });

  it("choosing one ticks reclaimed; going back to a virgin product unticks it", () => {
    const row = { product: "R-404A", reclaimed: false, qty: 10 };
    const reg = withProduct(row, "R-404A Reg");
    expect(reg).toEqual({ product: "R-404A Reg", reclaimed: true, qty: 10 });
    expect(withProduct(reg, "R-407C")).toEqual({ product: "R-407C", reclaimed: false, qty: 10 });
  });

  it("leaves reclaimed alone between virgin products and when the product does not change", () => {
    const rec = { product: "R-404A", reclaimed: true };
    expect(withProduct(rec, "R-407C").reclaimed).toBe(true);
    const unticked = { product: "R-404A Reg", reclaimed: false };
    expect(withProduct(unticked, "R-404A Reg")).toBe(unticked);
  });

  it('the product key does not add "(Rec.)" to a regenerated product (its name already says it)', () => {
    expect(productKey("R-404A", true)).toBe("R-404A (Rec.)");
    expect(productKey("R-404A", false)).toBe("R-404A");
    expect(productKey("R-404A Reg", true)).toBe("R-404A Reg");
    expect(productKey("R-404A Reg", false)).toBe("R-404A Reg");
  });
});
