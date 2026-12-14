"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { FormMessage } from "@/components/auth/form-error";
import { formatNumber, type GridLocale } from "@/components/grid/parsers";
import { Button } from "@/components/ui/button";
import { saveRecipe } from "../actions";

export interface RecipeItem {
  componentId: string;
  share: number;
}

export interface ComponentOption {
  id: string;
  name: string;
  isStock: boolean;
  /** reference cost €/kg (null if unknown) */
  costRef: number | null;
}

const BASE_NON_STOCK = new Set(["CO2", "R-143a", "R-152a", "R-290", "R-600", "R-600a", "R-601a"]);

/**
 * Recipe = shares of components (stock products and base non-stock components). What is left to
 * 100 % ("Self %") is the product itself as a non-stock component, valued at its own reference cost.
 */
export function RecipeEditor({
  productId,
  productName,
  productCostRef,
  initial,
  options,
  nonStockCost,
  canEdit,
}: {
  productId: string;
  productName: string;
  productCostRef: number | null;
  initial: RecipeItem[];
  options: ComponentOption[];
  nonStockCost: number | null;
  canEdit: boolean;
}) {
  const t = useTranslations("products.recipeEditor");
  const locale = useLocale() as GridLocale;
  const router = useRouter();
  const [items, setItems] = useState<RecipeItem[]>(initial);
  const [adding, setAdding] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const byId = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);
  const total = items.reduce((a, i) => a + i.share, 0);
  const self = Math.max(0, 1 - total);
  const over = total > 1 + 1e-9;
  const dirty = JSON.stringify(items) !== JSON.stringify(initial);
  const pct = (v: number) => formatNumber(Math.round(v * 1e4) / 100, locale);
  const used = new Set(items.map((i) => i.componentId));
  const available = options.filter((o) => o.id !== productId && !used.has(o.id));

  const save = () =>
    start(async () => {
      const res = await saveRecipe({ productId, items });
      if (res.ok) {
        setMessage({ kind: "ok", text: t("saved") });
        router.refresh();
      } else
        setMessage({
          kind: "error",
          text: res.error === "forbidden" ? t("forbidden") : t("invalid"),
        });
    });

  return (
    <div className="flex flex-col gap-4">
      <div tabIndex={0} className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm" data-testid="recipe-table">
          <thead className="bg-muted text-left text-xs">
            <tr>
              <th className="p-2 font-medium">{t("component")}</th>
              <th className="p-2 font-medium">{t("type")}</th>
              <th className="p-2 font-medium">{t("share")}</th>
              <th className="p-2 font-medium">{t("costRef")}</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => {
              const o = byId.get(it.componentId);
              return (
                <tr key={it.componentId} className="border-t">
                  <td className="p-2 font-medium">{o?.name ?? it.componentId}</td>
                  <td className="text-muted-foreground p-2 text-xs">
                    {o?.isStock
                      ? t("stockComponent")
                      : BASE_NON_STOCK.has(o?.name ?? "")
                        ? t("nonStockComponent")
                        : t("otherComponent")}
                  </td>
                  <td className="p-2">
                    <input
                      type="number"
                      step="any"
                      min={0}
                      max={100}
                      aria-label={`${t("share")} ${o?.name ?? ""}`}
                      disabled={!canEdit}
                      className="border-input bg-background h-8 w-28 rounded-md border px-2 text-sm"
                      value={Math.round(it.share * 1e6) / 1e4}
                      onChange={(e) => {
                        const v = Number(e.target.value) / 100;
                        setItems((cur) =>
                          cur.map((x, i) =>
                            i === idx
                              ? { ...x, share: Number.isFinite(v) ? Math.max(0, v) : 0 }
                              : x,
                          ),
                        );
                        setMessage(null);
                      }}
                    />{" "}
                    %
                  </td>
                  <td className="p-2 text-xs">
                    {o?.costRef == null ? "—" : formatNumber(o.costRef, locale, 2)}
                  </td>
                  <td className="p-2">
                    {canEdit && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t("remove")}
                        onClick={() => setItems((cur) => cur.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-muted/40 border-t">
              <td className="p-2 font-medium">
                {t("self")} ({productName})
              </td>
              <td className="text-muted-foreground p-2 text-xs">{t("nonStockComponent")}</td>
              <td className="p-2" data-testid="self-pct">
                {pct(self)} %
              </td>
              <td className="p-2 text-xs">
                {productCostRef == null ? "—" : formatNumber(productCostRef, locale, 2)}
              </td>
              <td />
            </tr>
          </tbody>
          <tfoot>
            <tr className="border-t font-medium">
              <td className="p-2" colSpan={2}>
                {t("total")}
              </td>
              <td className={`p-2 ${over ? "text-destructive" : ""}`} data-testid="recipe-total">
                {pct(total + self)} %
              </td>
              <td className="p-2 text-xs" colSpan={2}>
                {t("nonStockCost")}:{" "}
                {nonStockCost == null
                  ? t("unknownCost")
                  : `${formatNumber(nonStockCost, locale, 3)} €/kg`}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {over && <FormMessage kind="error">{t("over")}</FormMessage>}
      {message && (
        <FormMessage kind={message.kind === "ok" ? "success" : "error"}>{message.text}</FormMessage>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t("addComponent")}
            className="border-input bg-background h-8 rounded-md border px-2 text-sm"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
          >
            <option value="">{t("addComponent")}…</option>
            {available.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            disabled={!adding}
            onClick={() => {
              setItems((cur) => [...cur, { componentId: adding, share: 0 }]);
              setAdding("");
            }}
          >
            <Plus className="size-4" aria-hidden /> {t("add")}
          </Button>
          <Button size="sm" disabled={!dirty || over || pending} onClick={save}>
            {t("save")}
          </Button>
        </div>
      )}
    </div>
  );
}
