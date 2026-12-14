import type { FieldIssue } from "@/engine";
import type { GridMasters } from "@/lib/data/grid-types";
import type { GridLocale } from "./parsers";

/** Rows the generic grid can handle. */
export interface BaseRow {
  id: string;
  updatedAt: string | null;
  type: string;
}

export type ColKind = "text" | "number" | "percent" | "date" | "combo" | "bool" | "calc";

export interface GridCtx {
  locale: GridLocale;
  masters: GridMasters;
}

/**
 * Declarative column. Editable columns follow the order of the Excel input columns so a block
 * of cells can be copied from the workbook and pasted straight into the grid.
 */
export interface ColSpec<R extends BaseRow> {
  /** also the key used in validation issues (e.g. "qty") unless `issueField` says otherwise */
  id: string;
  /** i18n key under `grid.cols` */
  label: string;
  width: number;
  kind: ColKind;
  /** value shown / edited */
  get: (r: R) => unknown;
  /** returns the row with the value replaced (editable columns) */
  set?: (r: R, v: unknown) => R;
  /** combos: allowed values */
  options?: (ctx: GridCtx, r?: R) => readonly string[];
  /** decimals when displaying numbers */
  decimals?: number;
  /** per-row switch: true = read-only (in addition to the role restriction) */
  disabled?: (r: R, ctx: GridCtx) => boolean;
  /** field name used by the validators for this column */
  issueField?: string;
  /** text used for filtering/sorting/search (defaults to String(get(row))) */
  text?: (r: R, ctx: GridCtx) => string;
  /** frozen on the left while scrolling horizontally */
  sticky?: boolean;
  /** shown in the Excel-order paste dialog (editable input columns only) */
  paste?: boolean;
  calcFormat?: (value: unknown, ctx: GridCtx) => string;
  /** how a calculated column is exported to Excel */
  calcFmt?: "number" | "percent" | "text";
}

export type IssueMap = Map<string, FieldIssue[]>;
