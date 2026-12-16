"use client";

import { useLayoutEffect, useRef, useState } from "react";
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
  const [typed, setTyped] = useState(false);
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
  // The browser filters a <datalist> by the text in the input, so with "Sale" typed in only "Sale"
  // would be offered. While the cell is focused and untouched we show it empty (the current value
  // moves to the placeholder) so every option is listed; nothing changes until the user picks one.
  const pristine = focus && !typed;
  return (
    <input
      ref={ref}
      className="dsg-input"
      list={columnData.listId(rowData as never)}
      placeholder={pristine ? value : columnData.placeholder}
      style={{ pointerEvents: focus ? "auto" : "none" }}
      value={pristine ? "" : value}
      onBlur={() => setTyped(false)}
      onChange={(e) => {
        setTyped(true);
        setRowData(columnData.set(rowData as never, e.target.value) as never);
      }}
    />
  );
}
