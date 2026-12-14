"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Search, Trash2, Undo2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/grid/confirm-dialog";
import { formatDate, formatNumber, type GridLocale } from "@/components/grid/parsers";
import { cn } from "@/lib/utils";

export type ActionError = "forbidden" | "invalid" | "duplicate" | "inUse" | "notFound" | "generic";
export type ActionResult = { ok: true } | { ok: false; error: ActionError };

export interface FieldDef<T> {
  key: keyof T & string;
  /** already translated */
  label: string;
  kind: "text" | "number" | "percent" | "select" | "checkbox" | "date";
  options?: Array<{ value: string; label: string }>;
  /** allow an empty value in selects / numbers */
  nullable?: boolean;
  width?: string;
  readOnly?: (row: T, isNew: boolean) => boolean;
  step?: string;
  /** how the value reads when it can't be edited (default: formatted by kind) */
  display?: (row: T) => React.ReactNode;
}

interface Props<T extends { id: string }> {
  rows: T[];
  fields: FieldDef<T>[];
  canEdit: boolean;
  /** when given, an "add" row is shown above the table */
  newRow?: () => T;
  onSave: (row: T, isNew: boolean) => Promise<ActionResult>;
  onDelete?: (row: T) => Promise<ActionResult>;
  /** free-text filter over these keys */
  searchKeys?: Array<keyof T & string>;
  /** extra read-only cells (already translated headers + render) */
  extra?: Array<{ header: string; render: (row: T) => React.ReactNode; numeric?: boolean }>;
  testId?: string;
}

const inputClass =
  "border-input bg-background h-8 w-full min-w-0 rounded-md border px-2 text-sm outline-none transition-colors duration-150 hover:border-ring/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40";

const isNumeric = (kind: FieldDef<unknown>["kind"]) => kind === "number" || kind === "percent";

/** Read-only value, formatted for reading (no greyed-out inputs). */
function ReadValue<T extends { id: string }>({ field, row }: { field: FieldDef<T>; row: T }) {
  const t = useTranslations("editable");
  const locale = useLocale() as GridLocale;
  if (field.display) return <>{field.display(row)}</>;
  const value = row[field.key] as unknown;
  const empty = <span className="text-muted-foreground">—</span>;
  switch (field.kind) {
    case "checkbox":
      return value ? (
        <span className="text-brand-text inline-flex">
          <Check className="size-4" aria-hidden />
          <span className="sr-only">{t("yes")}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">
          <span aria-hidden>·</span>
          <span className="sr-only">{t("no")}</span>
        </span>
      );
    case "select": {
      if (value === null || value === undefined || value === "") return empty;
      return <>{field.options?.find((o) => o.value === value)?.label ?? String(value)}</>;
    }
    case "number":
      return typeof value === "number" ? <>{formatNumber(value, locale)}</> : empty;
    case "percent":
      return typeof value === "number" ? (
        <>{formatNumber(Math.round(value * 1e6) / 1e4, locale)} %</>
      ) : (
        empty
      );
    case "date":
      return typeof value === "string" && value ? <>{formatDate(value, locale)}</> : empty;
    default:
      return typeof value === "string" && value ? <>{value}</> : empty;
  }
}

function Cell<T extends { id: string }>({
  field,
  row,
  onChange,
}: {
  field: FieldDef<T>;
  row: T;
  onChange: (value: unknown) => void;
}) {
  const value = row[field.key] as unknown;
  const common = {
    "aria-label": field.label,
    className: cn(inputClass, isNumeric(field.kind) && "text-right tabular-nums"),
  };
  switch (field.kind) {
    case "checkbox":
      return (
        <input
          type="checkbox"
          className="size-4 align-middle"
          aria-label={field.label}
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
      );
    case "select":
      return (
        <select
          {...common}
          value={(value as string | null) ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        >
          {field.nullable && <option value="">—</option>}
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    case "number":
    case "percent": {
      const shown =
        typeof value === "number"
          ? field.kind === "percent"
            ? Math.round(value * 1e6) / 1e4
            : value
          : "";
      return (
        <input
          {...common}
          type="number"
          inputMode="decimal"
          step={field.step ?? "any"}
          value={shown}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") return onChange(null);
            const n = Number(raw);
            onChange(field.kind === "percent" ? n / 100 : n);
          }}
        />
      );
    }
    case "date":
      return (
        <input
          {...common}
          type="date"
          value={(value as string | null) ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        />
      );
    default:
      return (
        <input
          {...common}
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={(value as string | null) ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        />
      );
  }
}

/**
 * Small master-data table edited in place. Values that can't be changed (role without permission,
 * or keys of existing rows) read as plain text; the Save / Discard buttons only appear on rows
 * with changes, so the table stays quiet until something is edited.
 */
export function EditableTable<T extends { id: string }>(props: Props<T>) {
  const { rows, fields, canEdit, onSave, onDelete } = props;
  const t = useTranslations("editable");
  const router = useRouter();
  const [edits, setEdits] = useState<Record<string, T>>({});
  const [messages, setMessages] = useState<Record<string, { kind: "ok" | "error"; text: string }>>(
    {},
  );
  const [draft, setDraft] = useState<T | null>(null);
  const [search, setSearch] = useState("");
  const [toDelete, setToDelete] = useState<T | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(id);
  }, [notice]);
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle || !props.searchKeys) return rows;
    return rows.filter((r) =>
      props.searchKeys!.some((k) =>
        String(r[k] ?? "")
          .toLowerCase()
          .includes(needle),
      ),
    );
  }, [rows, search, props.searchKeys]);

  const say = (id: string, kind: "ok" | "error", text: string) =>
    setMessages((m) => ({ ...m, [id]: { kind, text } }));
  const clearMessage = (id: string) =>
    setMessages(({ [id]: _gone, ...rest }) => (void _gone, rest));
  const dropEdit = (id: string) => setEdits(({ [id]: _drop, ...rest }) => (void _drop, rest));

  const save = (row: T, isNew: boolean) =>
    startTransition(async () => {
      const res = await onSave(row, isNew);
      if (res.ok) {
        if (isNew) setDraft(null);
        else dropEdit(row.id);
        clearMessage(isNew ? "new" : row.id);
        setNotice(t("saved"));
        router.refresh();
      } else say(isNew ? "new" : row.id, "error", t(`errors.${res.error}`));
    });

  const remove = (row: T) =>
    startTransition(async () => {
      const res = await onDelete!(row);
      setToDelete(null);
      if (res.ok) router.refresh();
      else say(row.id, "error", t(`errors.${res.error}`));
    });

  const showActions = canEdit;
  const colCount = fields.length + (props.extra?.length ?? 0) + (showActions ? 1 : 0);

  const renderRow = (row: T, isNew: boolean) => {
    const current = isNew ? row : (edits[row.id] ?? row);
    const dirty = isNew || edits[row.id] !== undefined;
    const msgKey = isNew ? "new" : row.id;
    const msg = messages[msgKey];
    return (
      <tr
        key={isNew ? "new" : row.id}
        className={cn(
          "border-t transition-colors duration-150",
          dirty ? "bg-accent/60" : "hover:bg-muted/50",
        )}
        data-testid={isNew ? "new-row" : undefined}
        data-dirty={dirty || undefined}
      >
        {fields.map((f) => {
          const editable = canEdit && !(f.readOnly?.(current, isNew) ?? false);
          return (
            <td
              key={f.key}
              className={cn(
                "px-2 py-1.5 align-middle",
                isNumeric(f.kind) && "text-right",
                f.kind === "checkbox" && "text-center",
                !editable && "py-2",
              )}
              style={{ width: f.width }}
            >
              {editable ? (
                <Cell<T>
                  field={f}
                  row={current}
                  onChange={(v) => {
                    const next = { ...current, [f.key]: v } as T;
                    if (isNew) return setDraft(next);
                    // back to the stored values → the row is no longer "changed"
                    const same = fields.every((x) => next[x.key] === row[x.key]);
                    if (same) dropEdit(row.id);
                    else setEdits((e) => ({ ...e, [row.id]: next }));
                  }}
                />
              ) : (
                <ReadValue<T> field={f} row={current} />
              )}
            </td>
          );
        })}
        {props.extra?.map((x) => (
          <td
            key={x.header}
            className={cn(
              "text-muted-foreground px-2 py-1.5 align-middle text-xs whitespace-nowrap",
              x.numeric && "text-right",
            )}
          >
            {isNew ? null : x.render(current)}
          </td>
        ))}
        {showActions && (
          <td className="w-px px-2 py-1.5 align-middle whitespace-nowrap">
            <div className="flex items-center justify-end gap-1">
              {msg && (
                <span
                  role={msg.kind === "error" ? "alert" : "status"}
                  className={cn(
                    "max-w-56 text-xs whitespace-normal",
                    msg.kind === "error" ? "text-destructive" : "text-brand-text",
                  )}
                >
                  {msg.text}
                </span>
              )}
              {dirty && (
                <>
                  <Button size="sm" disabled={pending} onClick={() => save(current, isNew)}>
                    {isNew ? t("add") : t("save")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => {
                      clearMessage(msgKey);
                      if (isNew) setDraft(null);
                      else dropEdit(row.id);
                    }}
                  >
                    {isNew ? (
                      t("cancel")
                    ) : (
                      <>
                        <Undo2 aria-hidden />
                        <span className="sr-only">{t("discard")}</span>
                      </>
                    )}
                  </Button>
                </>
              )}
              {!isNew && onDelete && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t("delete")}
                  title={t("delete")}
                  onClick={() => setToDelete(row)}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </div>
          </td>
        )}
      </tr>
    );
  };

  return (
    <div className="flex flex-col gap-3" data-testid={props.testId}>
      {(props.searchKeys || (canEdit && props.newRow) || notice) && (
        <div className="flex min-h-8 flex-wrap items-center gap-2">
          {props.searchKeys && (
            <div className="relative w-full sm:w-64">
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                type="search"
                className="h-8 pl-8"
                placeholder={t("search")}
                aria-label={t("search")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}
          {canEdit && props.newRow && !draft && (
            <Button size="sm" variant="outline" onClick={() => setDraft(props.newRow!())}>
              <Plus aria-hidden /> {t("new")}
            </Button>
          )}
          {notice && (
            <span role="status" className="text-brand-text inline-flex items-center gap-1 text-xs">
              <Check className="size-3.5" aria-hidden />
              {notice}
            </span>
          )}
          {props.searchKeys && (
            <span className="text-muted-foreground ml-auto text-xs tabular-nums">
              {t("count", { shown: visible.length, total: rows.length })}
            </span>
          )}
        </div>
      )}
      <div tabIndex={0} className="max-h-[70vh] overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="text-left text-xs">
            <tr>
              {fields.map((f) => (
                <th
                  key={f.key}
                  scope="col"
                  className={cn(
                    "bg-muted sticky top-0 z-10 px-2 py-2 font-medium shadow-[inset_0_-1px_0_var(--border)]",
                    isNumeric(f.kind) && "text-right",
                    f.kind === "checkbox" && "text-center",
                  )}
                >
                  {f.label}
                </th>
              ))}
              {props.extra?.map((x) => (
                <th
                  key={x.header}
                  scope="col"
                  className={cn(
                    "bg-muted sticky top-0 z-10 px-2 py-2 font-medium shadow-[inset_0_-1px_0_var(--border)]",
                    x.numeric && "text-right",
                  )}
                >
                  {x.header}
                </th>
              ))}
              {showActions && (
                <th
                  scope="col"
                  className="bg-muted sticky top-0 z-10 px-2 py-2 shadow-[inset_0_-1px_0_var(--border)]"
                >
                  <span className="sr-only">{t("actions")}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {draft && renderRow(draft, true)}
            {visible.map((r) => renderRow(r, false))}
            {visible.length === 0 && !draft && (
              <tr>
                <td colSpan={colCount} className="text-muted-foreground px-2 py-6 text-center">
                  {t("empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={toDelete !== null}
        title={t("deleteTitle")}
        body={t("deleteBody")}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        onConfirm={() => toDelete && remove(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
