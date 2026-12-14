"use client";

import Link from "next/link";
import { useId, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, Clock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { AlertsPayload } from "@/app/api/alerts/route";
import { formatNumber, type GridLocale } from "@/components/grid/parsers";

const STORAGE_KEY = "rfc.stock-alerts.collapsed";
const listeners = new Set<() => void>();

/** Collapsed state lives in this browser only (no per-user state in the database). */
function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function writeCollapsed(value: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    // private mode / blocked storage: the banner just does not remember the choice
  }
  listeners.forEach((cb) => cb());
}

const MAX_INLINE = 4;

/**
 * Stock-break alerts, always visible in the app (no e-mail). The engine computes them on the server
 * (`/api/alerts`); the banner loads after the page so it never delays it, and refreshes when data
 * changes. Positions whose opening stock is still pending are listed apart, as a softer notice.
 */
export function StockAlertsBanner() {
  const t = useTranslations("alerts");
  const locale = useLocale() as GridLocale;
  const detailId = useId();
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);

  const { data } = useQuery({
    queryKey: ["alerts"],
    queryFn: async (): Promise<AlertsPayload> => {
      const res = await fetch("/api/alerts");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  if (!data) return null;
  const real = data.alerts.filter((a) => !a.pendingInventory);
  const pending = data.alerts.filter((a) => a.pendingInventory);
  if (real.length === 0 && pending.length === 0) return null;

  const month = (key: string) =>
    new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" }).format(
      new Date(`${key.slice(0, 7)}-01T00:00:00Z`),
    );
  const tonnes = (v: number) => formatNumber(v, locale, 3);

  return (
    <div className="mb-4 flex flex-col gap-2" data-testid="stock-alerts">
      {real.length > 0 && (
        <section
          role="status"
          aria-label={t("title", { count: real.length })}
          className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm"
          data-testid="stock-alerts-real"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <AlertTriangle className="size-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden />
            <p className="font-medium text-red-800 dark:text-red-300">
              {t("title", { count: real.length })}
            </p>
            <Link
              href="/rfc"
              className="rounded text-red-800 underline underline-offset-2 hover:text-red-900 focus-visible:ring-2 focus-visible:ring-red-500/60 focus-visible:outline-none dark:text-red-300"
            >
              {t("viewRfc")}
            </Link>
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-controls={detailId}
              onClick={() => writeCollapsed(!collapsed)}
              className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-red-800 hover:bg-red-500/10 focus-visible:ring-2 focus-visible:ring-red-500/60 focus-visible:outline-none dark:text-red-300"
            >
              {collapsed ? t("show") : t("hide")}
              <ChevronDown
                className={`size-3.5 transition-transform ${collapsed ? "" : "rotate-180"}`}
                aria-hidden
              />
            </button>
          </div>
          <ul
            id={detailId}
            hidden={collapsed}
            className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums"
          >
            {real.slice(0, MAX_INLINE).map((a) => (
              <li key={a.position} data-testid={`alert-${a.position}`}>
                <span className="font-medium">{a.position}</span>:{" "}
                {t("detail", { month: month(a.firstBreakMonth), min: tonnes(a.minStock) })}
              </li>
            ))}
            {real.length > MAX_INLINE && <li>{t("more", { count: real.length - MAX_INLINE })}</li>}
          </ul>
        </section>
      )}

      {pending.length > 0 && (
        <section
          role="status"
          aria-label={t("pendingTitle", { count: pending.length })}
          className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
          data-testid="stock-alerts-pending"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Clock className="size-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
            <p className="font-medium text-amber-900 dark:text-amber-300">
              {t("pendingTitle", { count: pending.length })}
            </p>
            <Link
              href="/purchases"
              className="rounded text-amber-900 underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-amber-500/60 focus-visible:outline-none dark:text-amber-300"
            >
              {t("loadInventory")}
            </Link>
          </div>
          <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
            {pending.map((a) => a.position).join(", ")}. {t("pendingHint")}
          </p>
        </section>
      )}
    </div>
  );
}
