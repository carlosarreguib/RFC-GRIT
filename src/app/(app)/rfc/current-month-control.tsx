"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { setCurrentMonthOverride } from "./actions";

export function CurrentMonthControl({
  currentMonth,
  simulated,
  label,
  canEdit,
}: {
  currentMonth: string;
  simulated: boolean;
  /** formatted current month, e.g. "dic 26" */
  label: string;
  canEdit: boolean;
}) {
  const t = useTranslations("rfc");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(currentMonth.slice(0, 7));
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);

  const apply = (ym: string | null) =>
    start(async () => {
      const res = await setCurrentMonthOverride(ym);
      setFailed(!res.ok);
      if (res.ok) {
        router.refresh();
        void queryClient.invalidateQueries({ queryKey: ["alerts"] });
      }
    });

  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm"
      data-testid="current-month"
    >
      <span>
        {t("currentMonth")}: <strong>{label}</strong>{" "}
        {simulated && (
          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-700 dark:text-amber-400">
            {t("simulated")}
          </span>
        )}
      </span>
      {canEdit && (
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label={t("simulateMonth")}
            className="border-input bg-background h-8 rounded-md border px-2 text-sm"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={pending || !value}
            onClick={() => apply(value)}
          >
            {t("simulate")}
          </Button>
          {simulated && (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => apply(null)}>
              {t("useReal")}
            </Button>
          )}
          {failed && (
            <span role="alert" className="text-destructive text-xs">
              {t("failed")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
