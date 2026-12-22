"use client";

import { useMemo } from "react";
import { LineGrid, newId } from "@/components/grid/line-grid";
import { PositionsDetail } from "@/components/grid/positions-detail";
import type { GridCtx } from "@/components/grid/col-spec";
import type { GridPayload, SaleRow } from "@/lib/data/grid-types";
import { refsOf } from "@/lib/data/refs";
import { validateSaleRow } from "@/lib/data/row-validation";
import { PERMISSIONS, canEditSaleType, type Role } from "@/lib/permissions";
import { deleteSale, saveSale } from "./actions";
import { saleSpecs } from "./sale-specs";

const blankRow = (type: SaleRow["type"], rep: string | null): SaleRow => ({
  id: newId(),
  updatedAt: null,
  type,
  rep,
  date: null,
  product: "",
  reclaimed: false,
  qty: null,
  market: null,
  customer: null,
  price: null,
  incoterm: null,
  status: null,
  prob: null,
  euPct: {},
  aerosolPct: null,
  notes: null,
  channel: "",
  category: "",
  productKey: "",
  basis: "",
  effProb: 0,
  amount: 0,
  weightedAmount: 0,
  countedKg: 0,
  countedAmount: 0,
  positions: {},
  salesOrigin: "n/a",
  cost: null,
  margin: null,
  marginPct: null,
});

export function SalesGrid({
  initial,
  role,
  defaultRep,
  onlyInvalid,
}: {
  initial: GridPayload<SaleRow>;
  role: Role;
  defaultRep: string | null;
  onlyInvalid?: boolean;
}) {
  const specs = useMemo(() => saleSpecs(role), [role]);
  const pasteColumns = useMemo(
    () => specs.filter((s) => s.kind !== "calc" && s.paste !== false),
    [specs],
  );
  const allowed = PERMISSIONS.saleTypes[role];
  const validate = (row: SaleRow, ctx: GridCtx) =>
    validateSaleRow(row, ctx.masters.validation, refsOf(ctx.masters));

  return (
    <LineGrid<SaleRow>
      entity="sales"
      initial={initial}
      specs={specs}
      pasteColumns={pasteColumns}
      onlyInvalid={onlyInvalid}
      validate={validate}
      canEditRow={(row) => canEditSaleType(role, row.type)}
      canCreate={allowed.length > 0}
      newRow={() => blankRow((allowed[0] ?? "Sale") as SaleRow["type"], defaultRep)}
      duplicate={(row) => ({ ...row, id: newId(), updatedAt: null })}
      actions={{
        save: (row, expected) => saveSale(row, expected),
        remove: (id, expected) => deleteSale(id, expected),
      }}
      detail={(row) => <PositionsDetail positions={row.positions} />}
    />
  );
}
