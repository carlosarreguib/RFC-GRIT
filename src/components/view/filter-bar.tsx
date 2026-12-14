"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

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
  "border-input bg-background h-8 w-full min-w-0 rounded-md border px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * Filters kept in the URL: the page re-renders on the server with the new query, and the view
 * can be shared as a link. Changing a filter never touches the data, only the query string.
 */
export function FilterBar({
  fields,
  values,
}: {
  fields: FilterField[];
  values: Record<string, string>;
}) {
  const t = useTranslations("filters");
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const [pending, start] = useTransition();

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(current.toString());
    if (value === "" || value === "All") next.delete(key);
    else next.set(key, value);
    start(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };
  const anyActive = fields.some((f) => !f.required && values[f.key]);

  return (
    <form
      className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 lg:grid-cols-6"
      aria-busy={pending}
      onSubmit={(e) => e.preventDefault()}
      aria-label={t("title")}
    >
      {fields.map((f) => (
        <label
          key={f.key}
          className="flex flex-col gap-1 text-xs font-medium"
          style={{ minWidth: f.width }}
        >
          {f.label}
          {f.kind === "select" ? (
            <select
              aria-label={f.label}
              className={control}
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
              className={control}
              type="number"
              inputMode="decimal"
              defaultValue={values[f.key] ?? ""}
              key={`${f.key}-${values[f.key] ?? ""}`}
              onBlur={(e) => e.target.value !== (values[f.key] ?? "") && set(f.key, e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && set(f.key, (e.target as HTMLInputElement).value)
              }
            />
          )}
        </label>
      ))}
      {anyActive && (
        <div className="flex items-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              start(() => {
                const keep = new URLSearchParams();
                for (const f of fields)
                  if (f.required && values[f.key]) keep.set(f.key, values[f.key]!);
                router.replace(`${pathname}${keep.size ? `?${keep}` : ""}`, { scroll: false });
              })
            }
          >
            {t("clear")}
          </Button>
        </div>
      )}
    </form>
  );
}
