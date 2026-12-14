"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/grid/confirm-dialog";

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
  extra?: Array<{ header: string; render: (row: T) => React.ReactNode }>;
  testId?: string;
}

const inputClass =
  "border-input bg-background h-8 w-full min-w-0 rounded-md border px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

function Cell<T extends { id: string }>({
  field,
  row,
  disabled,
  onChange,
}: {
  field: FieldDef<T>;
  row: T;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const value = row[field.key] as unknown;
  const common = { disabled, "aria-label": field.label, className: inputClass };
  switch (field.kind) {
    case "checkbox":
      return (
        <input
          type="checkbox"
          disabled={disabled}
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
          value={(value as string | null) ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}
        />
      );
  }
}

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

  const save = (row: T, isNew: boolean) =>
    startTransition(async () => {
      const res = await onSave(row, isNew);
      if (res.ok) {
        if (isNew) setDraft(null);
        else setEdits(({ [row.id]: _drop, ...rest }) => (void _drop, rest));
        setMessages(({ [isNew ? "new" : row.id]: _gone, ...rest }) => (void _gone, rest));
        setNotice(t("saved"));
        router.refresh();
      } else say(isNew ? "new" : row.id, "error", t(`errors.${res.error}`));
    });

  const remove = (row: T) =>
    startTransition(async () => {
      const res = await onDelete!(row);
      if (res.ok) {
        setToDelete(null);
        router.refresh();
      } else {
        setToDelete(null);
        say(row.id, "error", t(`errors.${res.error}`));
      }
    });

  const renderRow = (row: T, isNew: boolean) => {
    const current = isNew ? row : (edits[row.id] ?? row);
    const dirty = isNew || edits[row.id] !== undefined;
    const msg = messages[isNew ? "new" : row.id];
    return (
      <tr
        key={isNew ? "new" : row.id}
        className="border-t align-top"
        data-testid={isNew ? "new-row" : undefined}
      >
        {fields.map((f) => (
          <td key={f.key} className="p-1.5" style={{ width: f.width }}>
            <Cell<T>
              field={f}
              row={current}
              disabled={!canEdit || (f.readOnly?.(current, isNew) ?? false)}
              onChange={(v) => {
                const next = { ...current, [f.key]: v } as T;
                if (isNew) setDraft(next);
                else setEdits((e) => ({ ...e, [row.id]: next }));
              }}
            />
          </td>
        ))}
        {props.extra?.map((x) => (
          <td key={x.header} className="text-muted-foreground p-1.5 text-xs">
            {isNew ? null : x.render(current)}
          </td>
        ))}
        {canEdit && (
          <td className="p-1.5">
            <div className="flex items-center gap-2">
              <Button size="sm" disabled={!dirty || pending} onClick={() => save(current, isNew)}>
                {isNew ? t("add") : t("save")}
              </Button>
              {!isNew && onDelete && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("delete")}
                  onClick={() => setToDelete(row)}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              )}
              {msg && (
                <span
                  role={msg.kind === "error" ? "alert" : "status"}
                  className={`text-xs ${msg.kind === "error" ? "text-destructive" : "text-emerald-600"}`}
                >
                  {msg.text}
                </span>
              )}
            </div>
          </td>
        )}
      </tr>
    );
  };

  return (
    <div className="flex flex-col gap-3" data-testid={props.testId}>
      <div className="flex flex-wrap items-center gap-2">
        {props.searchKeys && (
          <Input
            className="h-8 w-60"
            placeholder={t("search")}
            aria-label={t("search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        {canEdit && props.newRow && !draft && (
          <Button size="sm" variant="outline" onClick={() => setDraft(props.newRow!())}>
            <Plus className="size-4" aria-hidden /> {t("new")}
          </Button>
        )}
        {notice && (
          <span role="status" className="text-xs text-emerald-600">
            {notice}
          </span>
        )}
        <span className="text-muted-foreground ml-auto text-xs">
          {t("count", { shown: visible.length, total: rows.length })}
        </span>
      </div>
      <div tabIndex={0} className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-xs">
            <tr>
              {fields.map((f) => (
                <th key={f.key} className="p-1.5 font-medium">
                  {f.label}
                </th>
              ))}
              {props.extra?.map((x) => (
                <th key={x.header} className="p-1.5 font-medium">
                  {x.header}
                </th>
              ))}
              {canEdit && <th className="p-1.5" />}
            </tr>
          </thead>
          <tbody>
            {draft && renderRow(draft, true)}
            {visible.map((r) => renderRow(r, false))}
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
