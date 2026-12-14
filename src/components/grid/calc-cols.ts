import type { BaseRow, ColSpec } from "./col-spec";
import { formatFraction, formatNumber } from "./parsers";

/** Read-only columns computed by the engine. */
export function calcNumber<R extends BaseRow>(
  id: string,
  label: string,
  width: number,
  get: (r: R) => number | null | undefined,
  decimals?: number,
): ColSpec<R> {
  return {
    id,
    label,
    width,
    kind: "calc",
    get,
    decimals,
    calcFmt: "number",
    calcFormat: (v, ctx) =>
      typeof v === "number" && Number.isFinite(v) ? formatNumber(v, ctx.locale, decimals) : "",
  };
}

export function calcPercent<R extends BaseRow>(
  id: string,
  label: string,
  width: number,
  get: (r: R) => number | null | undefined,
): ColSpec<R> {
  return {
    id,
    label,
    width,
    kind: "calc",
    get,
    calcFmt: "percent",
    calcFormat: (v, ctx) => (typeof v === "number" ? formatFraction(v, ctx.locale) : ""),
  };
}

export function calcText<R extends BaseRow>(
  id: string,
  label: string,
  width: number,
  get: (r: R) => string | null | undefined,
): ColSpec<R> {
  return {
    id,
    label,
    width,
    kind: "calc",
    get,
    calcFmt: "text",
    calcFormat: (v) => (v == null ? "" : String(v)),
  };
}
