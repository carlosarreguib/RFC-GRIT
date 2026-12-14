"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
// the "Dynamic" variant re-reads columns / rowClassName / createRow on every render
import { DynamicDataSheetGrid, type DataSheetGridRef } from "react-datasheet-grid";
import type { Operation } from "react-datasheet-grid/dist/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardPaste, FileSpreadsheet, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { FieldIssue } from "@/engine";
import type { GridPayload, GridRange } from "@/lib/data/grid-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveResponseAsFile } from "@/lib/download";
import { buildColumns, HeaderContext, type SortState } from "./build-columns";
import type { BaseRow, ColSpec, GridCtx } from "./col-spec";
import { ConfirmDialog } from "./confirm-dialog";
import { GridContextMenu } from "./context-menu";
import { PasteDialog, type PasteResult } from "./paste-dialog";
import type { GridLocale } from "./parsers";

export type SaveResult =
  | { ok: true; id: string; updatedAt: string }
  | {
      ok: false;
      error: "forbidden" | "invalid" | "conflict" | "notFound" | "unknownRef" | "generic";
      issues?: FieldIssue[];
    };

export interface LineGridActions<R extends BaseRow> {
  /** insert (id starts with "new-") or update with optimistic concurrency */
  save: (row: R, expectedUpdatedAt: string | null) => Promise<SaveResult>;
  remove: (
    id: string,
    expectedUpdatedAt: string | null,
  ) => Promise<{ ok: boolean; error?: string }>;
}

export interface LineGridProps<R extends BaseRow> {
  entity: "purchases" | "sales";
  initial: GridPayload<R>;
  specs: ColSpec<R>[];
  /** all issues of a row: required fields, ranges, unknown references */
  validate: (row: R, ctx: GridCtx) => FieldIssue[];
  canEditRow: (row: R, ctx: GridCtx) => boolean;
  /** can the user create rows at all? */
  canCreate: boolean;
  newRow: (ctx: GridCtx) => R;
  /** fresh copy of a row for "duplicate" (no id, no computed values) */
  duplicate: (row: R) => R;
  actions: LineGridActions<R>;
  /** extra content for the detail panel of the active row */
  detail?: (row: R, ctx: GridCtx) => React.ReactNode;
  /** start showing only the lines with mandatory fields empty (link from the Dashboard checks) */
  onlyInvalid?: boolean;
  /** builds a row from pasted cells (text), one entry per `paste` column in order */
  pasteColumns: ColSpec<R>[];
}

interface Local<R> {
  row: R;
  issues: FieldIssue[];
  status: "dirty" | "saving" | "error" | "conflict";
  rev: number;
  message?: string;
}

const isNew = (id: string) => id.startsWith("new-");
const newId = () => `new-${crypto.randomUUID()}`;

function orderFor<R extends BaseRow>(
  rows: R[],
  specs: ColSpec<R>[],
  ctx: GridCtx,
  sort: SortState | null,
  filters: Record<string, string>,
  search: string,
  predicate?: (row: R) => boolean,
): string[] {
  const textOf = (spec: ColSpec<R>, r: R) =>
    (spec.text ? spec.text(r, ctx) : String(spec.get(r) ?? "")).toLowerCase();
  const active = Object.entries(filters).filter(([, v]) => v.trim() !== "");
  const needle = search.trim().toLowerCase();
  let out = rows.filter((r) => {
    for (const [id, v] of active) {
      const spec = specs.find((s) => s.id === id);
      if (spec && !textOf(spec, r).includes(v.trim().toLowerCase())) return false;
    }
    if (needle && !specs.some((s) => textOf(s, r).includes(needle))) return false;
    if (predicate && !predicate(r)) return false;
    return true;
  });
  if (sort) {
    const spec = specs.find((s) => s.id === sort.id);
    if (spec) {
      const sign = sort.dir === "asc" ? 1 : -1;
      const key = (r: R) => {
        const v = spec.get(r);
        return typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : textOf(spec, r);
      };
      out = [...out].sort((a, b) => {
        const [x, y] = [key(a), key(b)];
        if (x === y) return 0;
        if (x === "" || x === null) return 1; // empties last
        if (y === "" || y === null) return -1;
        return (x < y ? -1 : 1) * sign;
      });
    }
  }
  return out.map((r) => r.id);
}

export function LineGrid<R extends BaseRow>(props: LineGridProps<R>) {
  const { entity, initial, specs, validate, canEditRow, newRow, duplicate, actions, pasteColumns } =
    props;
  const t = useTranslations("grid");
  const tc = useTranslations("grid.cols");
  const locale = useLocale() as GridLocale;
  const queryClient = useQueryClient();

  // ---------------------------------------------------------------- server data
  const [range, setRange] = useState<GridRange>(initial.range);
  const queryKey = useMemo(() => ["grid", entity, range] as const, [entity, range]);
  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<GridPayload<R>> => {
      const res = await fetch(`/api/grid/${entity}?range=${range}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    initialData: range === initial.range ? initial : undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const payload = query.data ?? initial;
  const ctx: GridCtx = useMemo(
    () => ({ locale, masters: payload.masters }),
    [locale, payload.masters],
  );
  const serverRows = payload.rows;
  const serverById = useMemo(() => new Map(serverRows.map((r) => [r.id, r])), [serverRows]);

  // ---------------------------------------------------------------- local edits
  const [local, setLocal] = useState<Record<string, Local<R>>>({});
  const localRef = useRef(local);
  localRef.current = local;
  const serverRef = useRef(serverById);
  serverRef.current = serverById;
  const updateLocal = useCallback(
    (fn: (prev: Record<string, Local<R>>) => Record<string, Local<R>>) => {
      const next = fn(localRef.current);
      localRef.current = next;
      setLocal(next);
    },
    [],
  );

  const [sort, setSort] = useState<SortState | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [onlyInvalid, setOnlyInvalid] = useState(props.onlyInvalid ?? false);
  const hasRequiredIssue = useCallback(
    (row: R) => validate(row, ctx).some((i) => i.code === "required"),
    [validate, ctx],
  );
  const predicate = onlyInvalid ? hasRequiredIssue : undefined;

  // visible order (ids). Recomputed when sort/filter/search/range or the loaded rows change,
  // NOT when a cell is edited (so a row does not jump away under the cursor).
  const [order, setOrder] = useState<string[]>(() =>
    orderFor(
      serverRows,
      specs,
      ctx,
      null,
      {},
      "",
      props.onlyInvalid ? hasRequiredIssue : undefined,
    ),
  );
  const orderKey = useRef("");
  useEffect(() => {
    const key = JSON.stringify([
      sort,
      filters,
      search,
      range,
      serverRows.length,
      serverRows[0]?.id,
    ]);
    if (key === orderKey.current) {
      // same view: just drop ids that disappeared on the server (deleted by someone else)
      setOrder((prev) => prev.filter((id) => serverRef.current.has(id) || id in localRef.current));
      return;
    }
    orderKey.current = key;
    const drafts = Object.keys(localRef.current).filter((id) => isNew(id));
    setOrder([...drafts, ...orderFor(serverRows, specs, ctx, sort, filters, search, predicate)]);
  }, [serverRows, sort, filters, search, range, specs, ctx, onlyInvalid, predicate]);

  const view: R[] = useMemo(
    () =>
      order
        .map((id) => local[id]?.row ?? serverById.get(id))
        .filter((r): r is R => r !== undefined),
    [order, local, serverById],
  );

  // ---------------------------------------------------------------- saving
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inflight = useRef(new Set<string>());
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  const scheduleRefetch = useCallback(() => {
    if (refetchTimer.current) clearTimeout(refetchTimer.current);
    refetchTimer.current = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ["grid", entity] });
      void queryClient.invalidateQueries({ queryKey: ["alerts"] }); // stock may have changed
    }, 700);
  }, [queryClient, entity]);

  const replaceIdInOrder = (from: string, to: string) =>
    setOrder((prev) => prev.map((id) => (id === from ? to : id)));

  const runSave = useCallback(
    async (id: string) => {
      const entry = localRef.current[id];
      if (!entry || entry.issues.length > 0 || entry.status === "conflict") return;
      if (inflight.current.has(id)) return; // a rev bump re-triggers once the call returns
      inflight.current.add(id);
      const rev = entry.rev;
      updateLocal((p) => (p[id] ? { ...p, [id]: { ...p[id]!, status: "saving" } } : p));

      const expected = isNew(id)
        ? null
        : (serverRef.current.get(id)?.updatedAt ?? entry.row.updatedAt);
      let res: SaveResult;
      try {
        res = await actions.save(entry.row, expected);
      } catch {
        res = { ok: false, error: "generic" };
      }
      inflight.current.delete(id);

      if (res.ok) {
        const finalId = res.id;
        const current = localRef.current[id];
        const saved = { ...entry.row, id: finalId, updatedAt: res.updatedAt } as R;
        // show the saved values right away; the engine columns refresh with the next reload
        queryClient.setQueryData<GridPayload<R>>(queryKey, (old) => {
          if (!old) return old;
          const exists = old.rows.some((r) => r.id === id || r.id === finalId);
          const rows = exists
            ? old.rows.map((r) => (r.id === id || r.id === finalId ? { ...r, ...saved } : r))
            : [{ ...saved }, ...old.rows];
          return { ...old, rows, total: exists ? old.total : old.total + 1 };
        });
        if (finalId !== id) replaceIdInOrder(id, finalId);
        setSavedCount((n) => n + 1);
        if (current && current.rev !== rev) {
          // edited again while saving: keep the local edit, now as an update of the saved row
          updateLocal((p) => {
            const { [id]: cur, ...rest } = p;
            return cur
              ? {
                  ...rest,
                  [finalId]: {
                    ...cur,
                    row: { ...cur.row, id: finalId, updatedAt: res.updatedAt } as R,
                    status: "dirty",
                  },
                }
              : rest;
          });
          scheduleSave(finalId);
        } else {
          updateLocal((p) => {
            const { [id]: _drop, ...rest } = p;
            void _drop;
            return rest;
          });
        }
        scheduleRefetch();
      } else if (res.error === "conflict") {
        updateLocal((p) =>
          p[id] ? { ...p, [id]: { ...p[id]!, status: "conflict", message: t("conflict") } } : p,
        );
      } else {
        updateLocal((p) =>
          p[id]
            ? {
                ...p,
                [id]: {
                  ...p[id]!,
                  status: "error",
                  issues: res.issues?.length ? res.issues : p[id]!.issues,
                  message: t(`errors.${res.error}`),
                },
              }
            : p,
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actions, queryClient, queryKey, scheduleRefetch, t, updateLocal],
  );

  const scheduleSave = useCallback(
    (id: string) => {
      const old = timers.current.get(id);
      if (old) clearTimeout(old);
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          void runSave(id);
        }, 450),
      );
    },
    [runSave],
  );

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) clearTimeout(timer);
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    },
    [],
  );

  /** Registers an edited/new row: validates it and saves it as soon as it is valid. */
  const commitRow = useCallback(
    (row: R) => {
      const issues = validate(row, ctx);
      const prev = localRef.current[row.id];
      updateLocal((p) => ({
        ...p,
        [row.id]: {
          row,
          issues,
          status: prev?.status === "conflict" ? "conflict" : "dirty",
          rev: (prev?.rev ?? 0) + 1,
          message: undefined,
        },
      }));
      if (issues.length === 0) scheduleSave(row.id);
    },
    [validate, ctx, updateLocal, scheduleSave],
  );

  // ---------------------------------------------------------------- grid events
  const [pendingDelete, setPendingDelete] = useState<R[] | null>(null);
  const gridRef = useRef<DataSheetGridRef>(null);
  const [activeRow, setActiveRow] = useState<number | null>(null);

  const onChange = (next: R[], operations: Operation[]) => {
    const kinds = new Set(operations.map((o) => o.type));
    if (kinds.has("DELETE")) {
      const keep = new Set(next.map((r) => r.id));
      const removed = view.filter((r) => !keep.has(r.id));
      if (removed.length > 0) setPendingDelete(removed);
      return;
    }
    if (kinds.has("CREATE")) {
      if (!props.canCreate) return;
      setOrder(next.map((r) => r.id));
    }
    const before = new Map(view.map((r) => [r.id, r]));
    for (const row of next) {
      const prev = before.get(row.id);
      if (prev !== row) commitRow(row);
    }
  };

  const confirmDelete = async () => {
    const rows = pendingDelete ?? [];
    setPendingDelete(null);
    for (const row of rows) {
      if (!isNew(row.id)) {
        const res = await actions.remove(
          row.id,
          serverRef.current.get(row.id)?.updatedAt ?? row.updatedAt,
        );
        if (!res.ok) {
          updateLocal((p) => ({
            ...p,
            [row.id]: {
              row: local[row.id]?.row ?? row,
              issues: [],
              status: "error",
              rev: (p[row.id]?.rev ?? 0) + 1,
              message: t(`errors.${res.error === "conflict" ? "conflict" : "generic"}`),
            },
          }));
          continue;
        }
        queryClient.setQueryData<GridPayload<R>>(queryKey, (old) =>
          old
            ? { ...old, rows: old.rows.filter((r) => r.id !== row.id), total: old.total - 1 }
            : old,
        );
      }
      updateLocal((p) => {
        const { [row.id]: _drop, ...rest } = p;
        void _drop;
        return rest;
      });
      setOrder((prev) => prev.filter((id) => id !== row.id));
    }
    scheduleRefetch();
  };

  const addRow = () => {
    if (!props.canCreate) return;
    const row = newRow(ctx);
    updateLocal((p) => ({
      ...p,
      [row.id]: { row, issues: validate(row, ctx), status: "dirty", rev: 1 },
    }));
    setOrder((prev) => [row.id, ...prev]);
    setTimeout(() => gridRef.current?.setActiveCell({ col: 0, row: 0 }), 50);
  };

  // ---------------------------------------------------------------- export
  const [exporting, setExporting] = useState(false);
  const exportExcel = async () => {
    setExporting(true);
    try {
      const ids = view.filter((r) => !isNew(r.id)).map((r) => r.id);
      const res = await fetch(`/api/export/${entity}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (res.ok) await saveResponseAsFile(res, `rfc-${entity}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  // ---------------------------------------------------------------- bulk paste
  const [pasteOpen, setPasteOpen] = useState(false);
  const importPasted = async (valid: R[], invalid: R[]): Promise<PasteResult> => {
    // invalid rows become red drafts in the grid; valid ones are saved right away
    for (const row of invalid) {
      updateLocal((p) => ({
        ...p,
        [row.id]: { row, issues: validate(row, ctx), status: "dirty", rev: 1 },
      }));
    }
    for (const row of valid) commitRow(row);
    setOrder((prev) => [...invalid.map((r) => r.id), ...valid.map((r) => r.id), ...prev]);
    return { saved: valid.length, kept: invalid.length };
  };

  // ---------------------------------------------------------------- columns
  const canEdit = useCallback((r: R) => canEditRow(r, ctx), [canEditRow, ctx]);
  const listPrefix = useRef(`dl-${entity}`).current;
  const columns = useMemo(
    () =>
      buildColumns<R>(
        specs,
        ctx,
        canEdit,
        (id) => `${listPrefix}-${id}`,
        (s) => tc(s.label as never),
        t("yes"),
        t("no"),
      ),
    [specs, ctx, canEdit, listPrefix, tc, t],
  );

  const issuesFor = (id: string) => local[id]?.issues;
  const specById = useMemo(() => new Map(specs.map((s) => [s.id, s])), [specs]);
  const cellClassName = ({ rowData, columnId }: { rowData: unknown; columnId?: string }) => {
    const row = rowData as R;
    const spec = columnId ? specById.get(columnId) : undefined;
    if (!spec) return undefined;
    const classes: string[] = [];
    if (spec.sticky) classes.push(`stk stk-${spec.id}`);
    const field = spec.issueField ?? spec.id;
    if (issuesFor(row.id)?.some((i) => i.field === field)) classes.push("cell-error");
    if (spec.kind === "calc") classes.push("cell-calc");
    else if (!canEdit(row) || spec.disabled?.(row, ctx)) classes.push("cell-off");
    return classes.join(" ") || undefined;
  };
  const rowClassName = ({ rowData }: { rowData: unknown }) => {
    const l = local[(rowData as R).id];
    if (!l) return undefined;
    if (l.status === "conflict") return "row-conflict";
    if (l.status === "saving") return "row-saving";
    if (l.issues.length > 0 || l.status === "error") return "row-invalid";
    return "row-draft";
  };

  // frozen columns: left offsets = measured gutter width + widths of the frozen columns before
  const stickyCss = useMemo(() => {
    let left = 0;
    const frozen = specs.filter((sp) => sp.sticky);
    return frozen
      .map((sp, i) => {
        const rule = `.line-grid .stk-${sp.id}{left:calc(var(--gutter-w,44px) + ${left}px)}${
          i === frozen.length - 1
            ? `.line-grid .stk-${sp.id}{box-shadow:2px 0 0 var(--border)}`
            : ""
        }`;
        left += sp.width;
        return rule;
      })
      .join("");
  }, [specs]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [gridHeight, setGridHeight] = useState(560);
  useLayoutEffect(() => {
    const fit = () => setGridHeight(Math.max(360, window.innerHeight - 360));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  // react-datasheet-grid renders unlabeled <input>s: name each one after its column header
  // (WCAG 4.1.2). The grid is virtualized, so new rows are labeled as they appear.
  useEffect(() => {
    const root = wrapRef.current;
    if (!root) return;
    let frame = 0;
    const label = () => {
      frame = 0;
      const headers = [...root.querySelectorAll<HTMLElement>(".dsg-cell-header")].map(
        (h) => h.querySelector("button span")?.textContent?.trim() || h.textContent?.trim() || "",
      );
      for (const row of root.querySelectorAll<HTMLElement>(".dsg-row")) {
        if (row.querySelector(".dsg-cell-header")) continue;
        [...row.children].forEach((cell, i) => {
          const name = headers[i];
          if (!name) return;
          for (const input of cell.querySelectorAll("input:not([aria-label])"))
            input.setAttribute("aria-label", name);
        });
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(label);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(root, { childList: true, subtree: true });
    schedule();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  useLayoutEffect(() => {
    const g = wrapRef.current?.querySelector<HTMLElement>(".dsg-cell-gutter");
    if (g) wrapRef.current!.style.setProperty("--gutter-w", `${g.getBoundingClientRect().width}px`);
  }, [view.length, gridHeight]);

  const headerState = useMemo(
    () => ({
      sort,
      filters,
      toggleSort: (id: string) =>
        setSort((s) =>
          s?.id !== id ? { id, dir: "asc" } : s.dir === "asc" ? { id, dir: "desc" } : null,
        ),
      setFilter: (id: string, value: string) => setFilters((f) => ({ ...f, [id]: value })),
    }),
    [sort, filters],
  );

  // ---------------------------------------------------------------- status line
  const entries = Object.values(local);
  const invalidCount = entries.filter((e) => e.issues.length > 0 || e.status === "error").length;
  const savingCount = entries.filter(
    (e) => e.status === "saving" || (e.status === "dirty" && e.issues.length === 0),
  ).length;
  const conflicts = entries.filter((e) => e.status === "conflict");
  const active = activeRow !== null ? view[activeRow] : undefined;
  const activeLocal = active ? local[active.id] : undefined;

  return (
    <div ref={wrapRef} className="line-grid flex flex-col gap-3">
      <style>{stickyCss}</style>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("range")} className="flex rounded-md border">
          {(["current", "all"] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`px-3 py-1.5 text-xs font-medium first:rounded-l-md last:rounded-r-md ${
                range === r
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {t(r === "current" ? "rangeCurrent" : "rangeAll")}
            </button>
          ))}
        </div>
        <Input
          className="h-8 w-56"
          placeholder={t("search")}
          aria-label={t("search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {onlyInvalid && (
          <button
            type="button"
            onClick={() => setOnlyInvalid(false)}
            className="rounded-md border border-amber-500/50 bg-amber-500/10 px-2 py-1 text-xs"
          >
            {t("onlyIncomplete")} ✕
          </button>
        )}
        {props.canCreate && (
          <>
            <Button size="sm" onClick={addRow}>
              <Plus className="size-4" aria-hidden /> {t("add")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setPasteOpen(true)}>
              <ClipboardPaste className="size-4" aria-hidden /> {t("pasteExcel")}
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={exporting}
          onClick={exportExcel}
          data-testid="grid-export"
        >
          <FileSpreadsheet className="size-4" aria-hidden /> {t("exportExcel")}
        </Button>
        <div
          className="text-muted-foreground ml-auto flex items-center gap-3 text-xs"
          role="status"
          aria-live="polite"
        >
          <span>{t("rows", { shown: view.length, total: payload.total })}</span>
          {invalidCount > 0 && (
            <span className="text-destructive font-medium">
              {t("invalidRows", { count: invalidCount })}
            </span>
          )}
          {savingCount > 0 ? (
            <span>{t("saving")}</span>
          ) : savedCount > 0 && invalidCount === 0 ? (
            <span>{t("allSaved")}</span>
          ) : null}
          {query.isFetching && <span>{t("refreshing")}</span>}
        </div>
      </div>

      {conflicts.length > 0 && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm"
        >
          {t("conflict")}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              updateLocal((p) =>
                Object.fromEntries(Object.entries(p).filter(([, v]) => v.status !== "conflict")),
              );
              void queryClient.invalidateQueries({ queryKey: ["grid", entity] });
            }}
          >
            {t("reload")}
          </Button>
        </div>
      )}

      <HeaderContext.Provider value={headerState}>
        {specs
          .filter((s) => s.kind === "combo")
          .map((s) => (
            <datalist key={s.id} id={`${listPrefix}-${s.id}`}>
              {(s.options?.(ctx) ?? []).map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          ))}
        <DynamicDataSheetGrid<R>
          ref={gridRef}
          value={view}
          onChange={onChange}
          columns={columns}
          rowKey="id"
          height={gridHeight}
          rowHeight={30}
          headerRowHeight={52}
          lockRows={!props.canCreate}
          disableContextMenu={!props.canCreate}
          contextMenuComponent={GridContextMenu}
          createRow={() => newRow(ctx)}
          duplicateRow={({ rowData }) => duplicate(rowData)}
          addRowsComponent={false}
          cellClassName={cellClassName}
          rowClassName={rowClassName}
          onActiveCellChange={({ cell }) => setActiveRow(cell ? cell.row : null)}
        />
      </HeaderContext.Provider>

      {active && (
        <div className="rounded-md border p-3 text-sm" data-testid="row-detail">
          {activeLocal && (activeLocal.issues.length > 0 || activeLocal.message) && (
            <ul className="text-destructive mb-2 list-disc pl-5">
              {activeLocal.message && <li>{activeLocal.message}</li>}
              {activeLocal.issues.map((i) => (
                <li key={`${i.field}-${i.code}`}>
                  {tc(
                    (specById.get(i.field)?.label ??
                      specs.find((s) => (s.issueField ?? s.id) === i.field)?.label ??
                      i.field) as never,
                  )}
                  {": "}
                  {t(`issue.${i.code}`)}
                </li>
              ))}
            </ul>
          )}
          {props.detail?.(active, ctx)}
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("deleteTitle")}
        body={t("deleteBody", { count: pendingDelete?.length ?? 0 })}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <PasteDialog<R>
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        columns={pasteColumns}
        ctx={ctx}
        newRow={() => newRow(ctx)}
        validate={validate}
        onImport={importPasted}
      />
    </div>
  );
}

export { newId };
