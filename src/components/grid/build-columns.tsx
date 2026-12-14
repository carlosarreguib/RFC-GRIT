"use client";

import { createContext, createElement, useContext } from "react";
import { createTextColumn, type Column } from "react-datasheet-grid";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { ComboCell, type ComboColumnData } from "./combo-cell";
import type { BaseRow, ColSpec, GridCtx } from "./col-spec";
import {
  formatDate,
  formatFraction,
  formatNumber,
  formatNumberRaw,
  matchOption,
  parseBoolean,
  parseDate,
  parseFraction,
  parseNumber,
} from "./parsers";

export interface SortState {
  id: string;
  dir: "asc" | "desc";
}

export interface HeaderState {
  sort: SortState | null;
  filters: Record<string, string>;
  toggleSort: (id: string) => void;
  setFilter: (id: string, value: string) => void;
}

export const HeaderContext = createContext<HeaderState>({
  sort: null,
  filters: {},
  toggleSort: () => {},
  setFilter: () => {},
});

/** Header: click the label to sort, type under it to filter this column. */
function HeaderCell({ id, label, filterable }: { id: string; label: string; filterable: boolean }) {
  const t = useTranslations("grid");
  const { sort, filters, toggleSort, setFilter } = useContext(HeaderContext);
  const active = sort?.id === id;
  const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <div className="flex w-full min-w-0 flex-col gap-0.5 py-0.5">
      <button
        type="button"
        className="flex items-center gap-1 truncate text-left"
        onClick={() => toggleSort(id)}
        onMouseDown={(e) => e.stopPropagation()}
        aria-label={t("sortBy", { column: label })}
      >
        <span className="truncate">{label}</span>
        <Icon className={`size-3 shrink-0 ${active ? "" : "opacity-40"}`} aria-hidden />
      </button>
      {filterable && (
        <input
          className="bg-background h-5 w-full min-w-0 rounded border px-1 text-[11px] font-normal"
          placeholder={t("filter")}
          aria-label={t("filterBy", { column: label })}
          value={filters[id] ?? ""}
          onChange={(e) => setFilter(id, e.target.value)}
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        />
      )}
    </div>
  );
}

type Accessor<R> = {
  get: (r: R) => unknown;
  set: (r: R, v: unknown) => R;
};

/** Same idea as react-datasheet-grid's keyColumn, but with getter/setter instead of a property key. */
function viaAccessors<R>(
  col: Partial<Column<unknown, unknown, string>>,
  { get, set }: Accessor<R>,
): Partial<Column<R, unknown, string>> {
  const Component = col.component!;
  return {
    ...col,
    columnData: col.columnData,
    component: (props) =>
      createElement(
        Component as never,
        {
          ...props,
          rowData: get(props.rowData),
          setRowData: (v: unknown) => props.setRowData(set(props.rowData, v)),
        } as never,
      ),
    deleteValue: ({ rowData, rowIndex }) =>
      set(rowData, col.deleteValue!({ rowData: get(rowData), rowIndex })),
    copyValue: ({ rowData, rowIndex }) => col.copyValue!({ rowData: get(rowData), rowIndex }),
    pasteValue: ({ rowData, value, rowIndex }) =>
      set(rowData, col.pasteValue!({ rowData: get(rowData), value, rowIndex })),
    isCellEmpty: ({ rowData, rowIndex }) => col.isCellEmpty!({ rowData: get(rowData), rowIndex }),
  } as Partial<Column<R, unknown, string>>;
}

const isNaNValue = (v: unknown) => typeof v === "number" && Number.isNaN(v);

export function buildColumns<R extends BaseRow>(
  specs: ColSpec<R>[],
  ctx: GridCtx,
  canEdit: (r: R) => boolean,
  listId: (specId: string) => string,
  labelOf: (spec: ColSpec<R>) => string,
  yes: string,
  no: string,
): Partial<Column<R, unknown, string>>[] {
  const { locale } = ctx;

  return specs.map((spec) => {
    const label = labelOf(spec);
    const identity = {
      get: spec.get as (r: R) => unknown,
      set: (spec.set ?? ((r: R) => r)) as Accessor<R>["set"],
    };
    const base: Partial<Column<R, unknown, string>> = {
      id: spec.id,
      title: <HeaderCell id={spec.id} label={label} filterable />,
      basis: spec.width,
      minWidth: spec.width,
      grow: 0,
      shrink: 0,
      headerClassName:
        [spec.kind === "calc" ? "header-calc" : "", spec.sticky ? `stk stk-${spec.id}` : ""]
          .filter(Boolean)
          .join(" ") || undefined,
    };
    const disabled = ({ rowData }: { rowData: R }) =>
      spec.kind === "calc" || !canEdit(rowData) || !!spec.disabled?.(rowData, ctx);

    let col: Partial<Column<unknown, unknown, string>>;
    switch (spec.kind) {
      case "number":
        col = createTextColumn<number | null>({
          alignRight: true,
          continuousUpdates: false,
          formatBlurredInput: (v) => (isNaNValue(v) ? "⚠" : formatNumber(v, locale, spec.decimals)),
          formatInputOnFocus: (v) => (isNaNValue(v) ? "" : formatNumberRaw(v, locale)),
          formatForCopy: (v) => formatNumberRaw(v, locale),
          parseUserInput: (s) => parseNumber(s, locale) ?? (s.trim() === "" ? null : Number.NaN),
          parsePastedValue: (s) => parseNumber(s, locale) ?? (s.trim() === "" ? null : Number.NaN),
        }) as never;
        break;
      case "percent":
        col = createTextColumn<number | null>({
          alignRight: true,
          continuousUpdates: false,
          formatBlurredInput: (v) => (isNaNValue(v) ? "⚠" : formatFraction(v, locale)),
          formatInputOnFocus: (v) => (isNaNValue(v) ? "" : formatFraction(v, locale)),
          formatForCopy: (v) => formatFraction(v, locale),
          parseUserInput: (s) => parseFraction(s, locale) ?? (s.trim() === "" ? null : Number.NaN),
          parsePastedValue: (s) =>
            parseFraction(s, locale) ?? (s.trim() === "" ? null : Number.NaN),
        }) as never;
        break;
      case "date":
        col = createTextColumn<string | null>({
          continuousUpdates: false,
          formatBlurredInput: (v) => formatDate(v, locale),
          formatInputOnFocus: (v) => formatDate(v, locale),
          formatForCopy: (v) => formatDate(v, locale),
          // unparseable text is kept as typed: the validator shows it in red
          parseUserInput: (s) => parseDate(s, locale) ?? (s.trim() === "" ? null : s.trim()),
          parsePastedValue: (s) => parseDate(s, locale) ?? (s.trim() === "" ? null : s.trim()),
        }) as never;
        break;
      case "bool":
        col = createTextColumn<boolean>({
          continuousUpdates: false,
          deletedValue: false,
          formatBlurredInput: (v) => (v ? yes : no),
          formatInputOnFocus: (v) => (v ? yes : no),
          formatForCopy: (v) => (v ? "Yes" : "No"),
          parseUserInput: (s) => parseBoolean(s) ?? false,
          parsePastedValue: (s) => parseBoolean(s) ?? false,
        }) as never;
        break;
      case "combo": {
        const options = (r?: R) => spec.options?.(ctx, r) ?? [];
        const comboData: ComboColumnData = {
          listId: () => listId(spec.id),
          get: ((v: unknown) => (typeof v === "string" ? v : "")) as never,
          set: ((_: unknown, text: string) => (text === "" ? null : text)) as never,
        };
        col = {
          component: ComboCell as never,
          columnData: comboData,
          keepFocus: false,
          disableKeys: false,
          deleteValue: () => null,
          copyValue: ({ rowData }: { rowData: unknown }) =>
            typeof rowData === "string" ? rowData : "",
          pasteValue: ({ value }: { value: string }) =>
            (matchOption(value, options()) ?? (value.trim() || null)) as never,
          isCellEmpty: ({ rowData }: { rowData: unknown }) =>
            rowData === null || rowData === undefined || rowData === "",
        } as never;
        // combos need the row to build their options in some cases, but the datalist is per column
        break;
      }
      case "calc":
        col = createTextColumn<string>({
          alignRight: true,
          formatBlurredInput: (v) => v ?? "",
          formatForCopy: (v) => v ?? "",
        }) as never;
        return {
          ...viaAccessors<R>(col, {
            get: (r) => (spec.calcFormat ?? String)(spec.get(r), ctx),
            set: (r) => r,
          }),
          ...base,
          disabled: true,
        } as Partial<Column<R, unknown, string>>;
      default:
        col = createTextColumn<string | null>({
          continuousUpdates: false,
          parseUserInput: (s) => (s.trim() === "" ? null : s.trim()),
        }) as never;
    }

    return { ...viaAccessors<R>(col, identity), ...base, disabled } as Partial<
      Column<R, unknown, string>
    >;
  });
}
