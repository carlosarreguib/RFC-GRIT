"use client";

import { useLayoutEffect, useRef } from "react";
import type { CellProps } from "react-datasheet-grid";

export interface ComboColumnData {
  /** id of a <datalist> rendered next to the grid */
  listId: (rowData: never) => string | undefined;
  get: (rowData: never) => string;
  set: (rowData: never, value: string) => never;
  placeholder?: string;
}

/**
 * Text cell with native autocomplete (<datalist>). While the cell is not being edited the input is
 * inert, so clicks and arrow keys keep navigating the sheet.
 */
export function ComboCell({
  rowData,
  setRowData,
  focus,
  columnData,
}: CellProps<unknown, ComboColumnData>) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (focus) {
      el.focus();
      el.select();
    } else {
      el.blur();
    }
  }, [focus]);

  const value = columnData.get(rowData as never);
  return (
    <input
      ref={ref}
      className="dsg-input"
      list={columnData.listId(rowData as never)}
      placeholder={columnData.placeholder}
      style={{ pointerEvents: focus ? "auto" : "none" }}
      value={value}
      onChange={(e) => setRowData(columnData.set(rowData as never, e.target.value) as never)}
    />
  );
}
