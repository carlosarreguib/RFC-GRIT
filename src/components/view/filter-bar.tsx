"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { ChevronDown, Loader2, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FilterField {
  key: string;
  /** already translated */
  label: string;
  kind: "select" | "number";
  options?: Array<{ value: string; label: string }>;
  /** select without the "All" entry (e.g. Year in the calendars) */
  required?: boolean;
  width?: string;
}

const control =
  "border-input bg-background h-8 w-full min-w-0 rounded-md border px-2 text-sm outline-none transition-colors duration-150 hover:border-ring/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40";
const activeControl = "border-ring bg-accent/50 font-medium";

/**
 * Filters kept in the URL: the page re-renders on the server with the new query, and the view
 * can be shared as a link. Changing a filter never touches the data, only the query string.
 * With `primary`, only the first fields are always shown; the rest fold under "More filters"
 * (open by default when one of them is in use).
 */
export function FilterBar({
  fields,
  values,
  primary,
}: {
  fields: FilterField[];
  values: Record<string, string>;
  /** number of fields always visible; the others can be folded */
  primary?: number;
}) {
  const t = useTranslations("filters");
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const [pending, start] = useTransition();
  const moreId = useId();

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(current.toString());
    if (value === "" || value === "All") next.delete(key);
    else next.set(key, value);
    start(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };
  const isActive = (f: FilterField) => !f.required && Boolean(values[f.key]);
  const activeCount = fields.filter(isActive).length;

  const foldable = primary !== undefined && fields.length > primary;
  const main = foldable ? fields.slice(0, primary) : fields;
  const rest = foldable ? fields.slice(primary) : [];
  const restActive = rest.filter(isActive).length;
  const [showMore, setShowMore] = useState(restActive > 0);

  const clear = () =>
    start(() => {
      const keep = new URLSearchParams();
      for (const f of fields) if (f.required && values[f.key]) keep.set(f.key, values[f.key]!);
      router.replace(`${pathname}${keep.size ? `?${keep}` : ""}`, { scroll: false });
    });

  const renderField = (f: FilterField) => (
    <label
      key={f.key}
      className="text-muted-foreground flex flex-col gap-1 text-xs font-medium"
      style={{ minWidth: f.width }}
    >
      {f.label}
      {f.kind === "select" ? (
        <select
          aria-label={f.label}
          className={cn(control, "text-foreground", isActive(f) && activeControl)}
          value={values[f.key] ?? ""}
          onChange={(e) => set(f.key, e.target.value)}
        >
          {!f.required && <option value="">{t("all")}</option>}
          {f.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          aria-label={f.label}
          className={cn(control, "text-foreground text-right", isActive(f) && activeControl)}
          type="number"
          inputMode="decimal"
          defaultValue={values[f.key] ?? ""}
          key={`${f.key}-${values[f.key] ?? ""}`}
          onBlur={(e) => e.target.value !== (values[f.key] ?? "") && set(f.key, e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && set(f.key, (e.target as HTMLInputElement).value)}
        />
      )}
    </label>
  );

  return (
    <form
      className="flex flex-col gap-3"
      aria-busy={pending}
      onSubmit={(e) => e.preventDefault()}
      aria-label={t("title")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <SlidersHorizontal className="text-muted-foreground size-4" aria-hidden />
        <span className="text-sm font-medium">{t("title")}</span>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs tabular-nums",
            activeCount > 0
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-muted-foreground",
          )}
        >
          {t("active", { count: activeCount })}
        </span>
        {pending && <Loader2 className="text-muted-foreground size-4 animate-spin" aria-hidden />}
        <div className="ml-auto flex items-center gap-1">
          {activeCount > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={clear}>
              <X aria-hidden />
              {t("clear")}
            </Button>
          )}
          {foldable && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={showMore}
              aria-controls={moreId}
              onClick={() => setShowMore((v) => !v)}
            >
              {showMore ? t("less") : t("more", { count: rest.length })}
              {restActive > 0 && !showMore && (
                <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs tabular-nums">
                  {restActive}
                </span>
              )}
              <ChevronDown
                className={cn("transition-transform duration-200", showMore && "rotate-180")}
                aria-hidden
              />
            </Button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
        {main.map(renderField)}
      </div>
      {foldable && (
        <div
          id={moreId}
          hidden={!showMore}
          className="grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 sm:grid-cols-3 lg:grid-cols-6"
        >
          {rest.map(renderField)}
        </div>
      )}
    </form>
  );
}
