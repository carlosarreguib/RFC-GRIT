"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { FieldIssue } from "@/engine";
import { Button } from "@/components/ui/button";
import { buildColumns } from "./build-columns";
import type { BaseRow, ColSpec, GridCtx } from "./col-spec";

export interface PasteResult {
  saved: number;
  kept: number;
}

/**
 * Bulk paste from Excel: validates every line first and reports the errors; valid lines are
 * saved, invalid ones are added to the grid in red so they can be fixed in place.
 */
export function PasteDialog<R extends BaseRow>(props: {
  open: boolean;
  onClose: () => void;
  columns: ColSpec<R>[];
  ctx: GridCtx;
  newRow: () => R;
  validate: (row: R, ctx: GridCtx) => FieldIssue[];
  onImport: (valid: R[], invalid: R[]) => Promise<PasteResult>;
}) {
  const t = useTranslations("grid.paste");
  const tg = useTranslations("grid");
  const tc = useTranslations("grid.cols");
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [hasHeader, setHasHeader] = useState(false);
  const [result, setResult] = useState<PasteResult | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setResult(null);
    props.onClose();
  };

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.open && !d.open) d.showModal();
    if (!props.open && d.open) d.close();
  }, [props.open]);

  const cols = useMemo(
    () =>
      buildColumns<R>(
        props.columns,
        props.ctx,
        () => true,
        () => "",
        (s) => tc(s.label as never),
        tg("yes"),
        tg("no"),
      ),
    [props.columns, props.ctx, tc, tg],
  );

  const parsed = useMemo(() => {
    const lines = text
      .replace(/\r/g, "")
      .split("\n")
      .filter((l) => l.trim() !== "");
    const body = hasHeader ? lines.slice(1) : lines;
    return body.map((line, n) => {
      const cells = line.split("\t");
      let row = props.newRow();
      cols.forEach((col, i) => {
        row = col.pasteValue!({ rowData: row, value: cells[i] ?? "", rowIndex: n });
      });
      return { row, issues: props.validate(row, props.ctx), n: n + 1 + (hasHeader ? 1 : 0) };
    });
    // newRow() creates a fresh id each time: parse only when the text/options change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, hasHeader, cols]);

  const valid = parsed.filter((p) => p.issues.length === 0);
  const invalid = parsed.filter((p) => p.issues.length > 0);
  const labelOf = (field: string) => {
    const spec = props.columns.find((s) => (s.issueField ?? s.id) === field);
    return spec ? tc(spec.label as never) : field;
  };

  const doImport = async () => {
    setBusy(true);
    try {
      setResult(
        await props.onImport(
          valid.map((p) => p.row),
          invalid.map((p) => p.row),
        ),
      );
      setText("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="bg-card text-card-foreground m-auto max-h-[90vh] w-full max-w-4xl overflow-auto rounded-lg border p-5 shadow-lg backdrop:bg-black/40"
    >
      <h2 className="text-base font-semibold">{t("title")}</h2>
      <p className="text-muted-foreground mt-1 text-sm">{t("help")}</p>
      <p className="text-muted-foreground mt-1 text-xs">
        {t("columnOrder")}: {props.columns.map((c) => tc(c.label as never)).join(" · ")}
      </p>

      <textarea
        aria-label={t("title")}
        data-testid="paste-textarea"
        className="bg-background mt-3 h-32 w-full rounded-md border p-2 font-mono text-xs"
        placeholder={t("placeholder")}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setResult(null);
        }}
      />
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={hasHeader}
          onChange={(e) => setHasHeader(e.target.checked)}
        />
        {t("hasHeader")}
      </label>

      {parsed.length > 0 && (
        <div className="mt-3" data-testid="paste-preview">
          <p className="text-sm font-medium">
            {t("summary", { valid: valid.length, invalid: invalid.length })}
          </p>
          {invalid.length > 0 && (
            <table className="mt-2 w-full text-xs">
              <thead className="text-muted-foreground text-left">
                <tr>
                  <th className="p-1">{t("line")}</th>
                  <th className="p-1">{t("problems")}</th>
                </tr>
              </thead>
              <tbody>
                {invalid.map((p) => (
                  <tr key={p.n} className="border-t align-top">
                    <td className="p-1">{p.n}</td>
                    <td className="text-destructive p-1">
                      {p.issues
                        .map((i) => `${labelOf(i.field)}: ${tg(`issue.${i.code}`)}`)
                        .join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {result && (
        <p
          role="status"
          className="mt-3 rounded-md bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400"
        >
          {t("done", { saved: result.saved, kept: result.kept })}
        </p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={close}>
          {t("close")}
        </Button>
        <Button size="sm" disabled={busy || parsed.length === 0} onClick={doImport}>
          {t("import", { count: valid.length, kept: invalid.length })}
        </Button>
      </div>
    </dialog>
  );
}
