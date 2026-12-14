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
import { validatePurchaseRow } from "@/lib/data/row-validation";
import type { PurchaseRow } from "@/lib/data/grid-types";
import { purchaseWriteSchema } from "@/lib/data/write-schemas";
import { canEditPurchaseType } from "@/lib/permissions";

export async function savePurchase(
  input: unknown,
  expectedUpdatedAt: string | null,
): Promise<SaveOutcome> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "forbidden" };

  const parsed = purchaseWriteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const w = parsed.data;
  if (!canEditPurchaseType(user.role, w.type)) return { ok: false, error: "forbidden" };

  const lookups = await loadLookups();
  const issues = validatePurchaseRow(
    { ...(w as unknown as PurchaseRow) },
    lookups.validation,
    lookups.refs,
  );
  if (issues.length > 0) return { ok: false, error: "invalid", issues };

  const values = {
    type: w.type,
    rep_id: w.rep ? (lookups.repId.get(w.rep) ?? null) : null,
    order_date: w.orderDate,
    delivery_date: w.deliveryDate,
    product_id: lookups.productId.get(w.product)!,
    reclaimed: w.reclaimed,
    qty: w.qty,
    origin: w.origin,
    supplier_id: w.supplier ? (lookups.companyId.get(w.supplier) ?? null) : null,
    price: w.price,
    incoterm: w.incoterm,
    status: w.status,
    prob: w.prob,
    notes: w.notes,
  };

  return isNewId(w.id)
    ? insertLine("purchases", values)
    : updateWithConcurrency("purchases", w.id, expectedUpdatedAt, values, (stored) =>
        canEditPurchaseType(user.role, stored as "Purchase"),
      );
}

export async function deletePurchase(id: string, expectedUpdatedAt: string | null) {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "forbidden" } as const;
  return deleteWithConcurrency("purchases", id, expectedUpdatedAt, (stored) =>
    canEditPurchaseType(user.role, stored as "Purchase"),
  );
}
