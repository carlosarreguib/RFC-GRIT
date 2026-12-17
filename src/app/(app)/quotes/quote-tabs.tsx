"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/quotes", key: "calculator" },
  { href: "/quotes/offers", key: "offers" },
  { href: "/quotes/costs", key: "costs" },
] as const;

export function QuoteTabs({ showCosts }: { showCosts: boolean }) {
  const t = useTranslations("quotes.tabs");
  const path = usePathname();
  return (
    <nav aria-label={t("label")} className="border-b">
      <ul className="-mb-px flex gap-1">
        {TABS.filter((tab) => showCosts || tab.key !== "costs").map((tab) => {
          const active = path === tab.href;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center border-b-2 px-3 text-sm font-medium transition-colors duration-150",
                  active
                    ? "border-brand-green text-foreground"
                    : "text-muted-foreground hover:text-foreground border-transparent",
                )}
              >
                {t(tab.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
