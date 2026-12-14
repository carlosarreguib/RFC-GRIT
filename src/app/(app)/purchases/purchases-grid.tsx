"use client";

import { useMemo } from "react";
import { LineGrid, newId } from "@/components/grid/line-grid";
import { PositionsDetail } from "@/components/grid/positions-detail";
import type { GridCtx } from "@/components/grid/col-spec";
import type { GridPayload, PurchaseRow } from "@/lib/data/grid-types";
import { refsOf } from "@/lib/data/refs";
import { validatePurchaseRow } from "@/lib/data/row-validation";
import { PERMISSIONS, canEditPurchaseType, type Role } from "@/lib/permissions";
import { deletePurchase, savePurchase } from "./actions";
import { purchaseSpecs } from "./purchase-specs";

const blankRow = (type: PurchaseRow["type"], rep: string | null): PurchaseRow => ({
  id: newId(),
  updatedAt: null,
  type,
  rep,
  orderDate: null,
  deliveryDate: null,
  product: "",
  reclaimed: false,
  qty: null,
  origin: null,
  supplier: null,
  price: null,
  incoterm: null,
  status: null,
  prob: null,
  notes: null,
  category: "",
  basis: "",
  effProb: 0,
  amount: 0,
  countedKg: 0,
  countedAmount: 0,
  tco2eq: 0,
  quotaTco2eq: 0,
  positions: {},
});

export function PurchasesGrid({
  initial,
  role,
  defaultRep,
  onlyInvalid,
}: {
  initial: GridPayload<PurchaseRow>;
  role: Role;
  defaultRep: string | null;
  onlyInvalid?: boolean;
}) {
  const specs = useMemo(() => purchaseSpecs(role), [role]);
  const pasteColumns = useMemo(() => specs.filter((s) => s.kind !== "calc"), [specs]);
  const allowed = PERMISSIONS.purchaseTypes[role];
  const validate = (row: PurchaseRow, ctx: GridCtx) =>
    validatePurchaseRow(row, ctx.masters.validation, refsOf(ctx.masters));

  return (
    <LineGrid<PurchaseRow>
      entity="purchases"
      initial={initial}
      specs={specs}
      pasteColumns={pasteColumns}
      onlyInvalid={onlyInvalid}
      validate={validate}
      canEditRow={(row) => canEditPurchaseType(role, row.type)}
      canCreate={allowed.length > 0}
      newRow={() => blankRow((allowed[0] ?? "Purchase") as PurchaseRow["type"], defaultRep)}
      duplicate={(row) => ({ ...row, id: newId(), updatedAt: null })}
      actions={{
        save: (row, expected) => savePurchase(row, expected),
        remove: (id, expected) => deletePurchase(id, expected),
      }}
      detail={(row) => <PositionsDetail positions={row.positions} />}
    />
  );
}
