import "server-only";
import type { Role } from "@/lib/permissions";
import { getEngineResult, loadGridLists } from "./engine-cache";
import { buildMasters, inRange, purchaseRow, saleRow } from "./grid-rows";
import type { GridPayload, GridRange, PurchaseRow, SaleRow } from "./grid-types";

export async function purchasesPayload(range: GridRange, role: Role): Promise<GridPayload<PurchaseRow>> {
  const [r, lists] = await Promise.all([getEngineResult(), loadGridLists()]);
  const rows = r.purchases
    .filter((l) => inRange(l.year, range, r.currentMonth))
    .map(purchaseRow)
    .reverse(); // newest first
  return {
    rows,
    masters: buildMasters(r, lists.companies, lists.reps, lists.incoterms),
    role,
    range,
    total: r.purchases.length,
  };
}

export async function salesPayload(range: GridRange, role: Role): Promise<GridPayload<SaleRow>> {
  const [r, lists] = await Promise.all([getEngineResult(), loadGridLists()]);
  const rows = r.sales
    .filter((l) => inRange(l.year, range, r.currentMonth))
    .map(saleRow)
    .reverse();
  return {
    rows,
    masters: buildMasters(r, lists.companies, lists.reps, lists.incoterms),
    role,
    range,
    total: r.sales.length,
  };
}
