import type { BaseRow, ColSpec } from "@/components/grid/col-spec";
import type { ExportCtx } from "./context";
import { addTable, isoToDate, newWorkbook, toBuffer, type XCol, type XKind } from "./xlsx";

function kindOf<R extends BaseRow>(s: ColSpec<R>): XKind {
  if (s.kind === "date") return "date";
  if (s.kind === "percent") return "percent";
  if (s.kind === "number") return s.id === "qty" ? "num3" : s.id === "price" ? "num2" : "num6";
  if (s.kind === "calc") {
    if (s.calcFmt === "percent") return "percent";
    if (s.calcFmt === "number") {
      const d = s.decimals;
      return d === 0
        ? "int"
        : d === 1
          ? "num1"
          : d === 3
            ? "num3"
            : d === undefined
              ? "num6"
              : "num2";
    }
  }
  return "text";
}

/** Columns of a line grid (inputs in Excel order, then the engine's columns), headers translated. */
export function gridXlsxColumns<R extends BaseRow>(specs: ColSpec<R>[], ctx: ExportCtx): XCol<R>[] {
  return specs.map((s) => {
    const kind = kindOf(s);
    return {
      header: ctx.t(`grid.cols.${s.label}`),
      width: Math.max(10, Math.round(s.width / 7)),
      kind,
      value: (row) => {
        const v = s.get(row);
        if (s.kind === "bool") return v ? ctx.t("grid.yes") : ctx.t("grid.no");
        if (kind === "date") return typeof v === "string" ? (isoToDate(v) ?? v) : null;
        if (typeof v === "number") return Number.isFinite(v) ? v : null;
        return v === null || v === undefined ? null : String(v);
      },
    };
  });
}

export async function gridWorkbook<R extends BaseRow>(
  sheet: string,
  rows: R[],
  specs: ColSpec<R>[],
  ctx: ExportCtx,
): Promise<Buffer> {
  const wb = newWorkbook(ctx, sheet);
  addTable(wb, sheet, gridXlsxColumns(specs, ctx), rows);
  return toBuffer(wb);
}
