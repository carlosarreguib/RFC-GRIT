"use server";

import { getCurrentUser } from "@/lib/auth/dal";
import {
  deleteWithConcurrency,
  insertLine,
  isNewId,
  updateWithConcurrency,
  type SaveOutcome,
} from "@/lib/data/line-actions";
import { loadLookups } from "@/lib/data/lookups";
import { validateSaleRow } from "@/lib/data/row-validation";
import type { SaleRow } from "@/lib/data/grid-types";
import { saleWriteSchema } from "@/lib/data/write-schemas";
import { canEditSaleType } from "@/lib/permissions";

export async function saveSale(
  input: unknown,
  expectedUpdatedAt: string | null,
): Promise<SaveOutcome> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "forbidden" };

  const parsed = saleWriteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const w = parsed.data;
  if (!canEditSaleType(user.role, w.type)) return { ok: false, error: "forbidden" };

  const lookups = await loadLookups();
  const issues = validateSaleRow(
    { ...(w as unknown as SaleRow) },
    lookups.validation,
    lookups.refs,
  );
  if (issues.length > 0) return { ok: false, error: "invalid", issues };

  const values = {
    type: w.type,
    rep_id: w.rep ? (lookups.repId.get(w.rep) ?? null) : null,
    date: w.date,
    product_id: lookups.productId.get(w.product)!,
    reclaimed: w.reclaimed,
    qty: w.qty,
    market: w.market,
    channel: w.channel || null,
    customer_id: w.customer ? (lookups.companyId.get(w.customer) ?? null) : null,
    price: w.price,
    incoterm: w.incoterm,
    status: w.status,
    prob: w.prob,
    // only the components the user filled in; a missing key means "use the product default"
    eu_pct_by_component: Object.fromEntries(
      Object.entries(w.euPct).filter(([, v]) => v !== null && v !== undefined),
    ),
    aerosol_pct: w.aerosolPct,
    notes: w.notes,
  };

  return isNewId(w.id)
    ? insertLine("sales", values)
    : updateWithConcurrency("sales", w.id, expectedUpdatedAt, values, (stored) =>
        canEditSaleType(user.role, stored as "Sale"),
      );
}

export async function deleteSale(id: string, expectedUpdatedAt: string | null) {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "forbidden" } as const;
  return deleteWithConcurrency("sales", id, expectedUpdatedAt, (stored) =>
    canEditSaleType(user.role, stored as "Sale"),
  );
}
