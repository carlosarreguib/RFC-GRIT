"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatNumber, type GridLocale } from "./parsers";

/** kg that the active line moves in each stock position (engine output). */
export function PositionsDetail({ positions }: { positions: Record<string, number | null> }) {
  const t = useTranslations("grid.detail");
  const locale = useLocale() as GridLocale;
  const entries = Object.entries(positions).filter(([, v]) => v === null || v !== 0);
  return (
    <div>
      <p className="text-muted-foreground mb-1 text-xs font-medium">{t("positions")}</p>
      {entries.length === 0 ? (
        <p className="text-muted-foreground text-xs">{t("none")}</p>
      ) : (
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-xs" data-testid="positions-list">
          {entries.map(([pos, kg]) => (
            <li key={pos}>
              <span className="font-medium">{pos}</span>:{" "}
              {kg === null ? t("pending") : `${formatNumber(kg, locale, 3)} kg`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
