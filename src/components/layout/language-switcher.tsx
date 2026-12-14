"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { setLocale } from "@/i18n/actions";
import { locales } from "@/i18n/config";
import { cn } from "@/lib/utils";

export function LanguageSwitcher() {
  const t = useTranslations();
  const current = useLocale();
  const [pending, startTransition] = useTransition();

  return (
    <div role="group" aria-label={t("header.language")} className="flex rounded-md border">
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          disabled={pending}
          aria-pressed={current === locale}
          aria-label={`${locale.toUpperCase()} – ${t(`locale.${locale}`)}`}
          title={t(`locale.${locale}`)}
          onClick={() => startTransition(() => setLocale(locale))}
          className={cn(
            "px-2.5 py-1 text-xs font-medium uppercase transition-colors first:rounded-l-md last:rounded-r-md",
            current === locale
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted",
          )}
        >
          {locale}
        </button>
      ))}
    </div>
  );
}
