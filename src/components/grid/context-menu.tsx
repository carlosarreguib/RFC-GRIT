"use client";

import { useEffect, useRef } from "react";
import type { ContextMenuComponentProps, ContextMenuItem } from "react-datasheet-grid";
import { useTranslations } from "next-intl";

/** Translated replacement for the library's English context menu. */
export function GridContextMenu({ clientX, clientY, items, close }: ContextMenuComponentProps) {
  const t = useTranslations("grid.menu");
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [close]);

  const label = (item: ContextMenuItem): string => {
    switch (item.type) {
      case "INSERT_ROW_BELLOW":
        return t("insertBelow");
      case "DELETE_ROW":
        return t("deleteRow");
      case "DELETE_ROWS":
        return t("deleteRows", { count: item.toRow - item.fromRow + 1 });
      case "DUPLICATE_ROW":
        return t("duplicateRow");
      case "DUPLICATE_ROWS":
        return t("duplicateRows", { count: item.toRow - item.fromRow + 1 });
      case "COPY":
        return t("copy");
      case "CUT":
        return t("cut");
      case "PASTE":
        return t("paste");
    }
  };

  return (
    <ul
      ref={ref}
      role="menu"
      style={{ left: clientX, top: clientY }}
      className="bg-popover text-popover-foreground fixed z-50 min-w-44 rounded-md border p-1 text-sm shadow-md"
    >
      {items.map((item) => (
        <li key={item.type} role="none">
          <button
            type="button"
            role="menuitem"
            className="hover:bg-muted w-full rounded px-2 py-1.5 text-left"
            onClick={() => {
              item.action();
              close();
            }}
          >
            {label(item)}
          </button>
        </li>
      ))}
    </ul>
  );
}
