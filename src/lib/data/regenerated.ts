/**
 * Regenerated products are their own products named "<virgin> Reg" (e.g. "R-404A Reg"), with
 * their own stock and cost (decision 2026-12-23). Choosing one in a grid ticks "reclaimed".
 */
export const isRegenerated = (product: string | null | undefined): boolean =>
  !!product && / Reg$/.test(product);

/**
 * The row after its product changes: a regenerated product ticks "reclaimed"; going from a
 * regenerated product back to another one unticks it. It can still be changed by hand.
 */
export function withProduct<R extends { product: string; reclaimed: boolean }>(
  r: R,
  product: R["product"],
): R {
  if (product === r.product) return r;
  const reclaimed = isRegenerated(product)
    ? true
    : isRegenerated(r.product)
      ? false
      : r.reclaimed;
  return { ...r, product, reclaimed };
}
