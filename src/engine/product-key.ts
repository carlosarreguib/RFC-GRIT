/** Regenerated products are named "<virgin> Reg" (e.g. "R-404A Reg"; decision 2026-12-23). */
export const isRegenerated = (product: string | null | undefined): boolean =>
  !!product && / Reg$/.test(product);

/**
 * Product key (DOMAIN_RULES §1): the product, plus " (Rec.)" on reclaimed lines, except for the
 * regenerated products, whose name already says it ("R-404A Reg", never "R-404A Reg (Rec.)").
 */
export const productKey = (product: string, reclaimed: boolean): string =>
  product + (reclaimed && !isRegenerated(product) ? " (Rec.)" : "");
