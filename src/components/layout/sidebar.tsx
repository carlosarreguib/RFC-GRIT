"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { canCloseYear, canManageUsers, type Role } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { BRAND_ICON, NAV_ITEMS } from "./nav-items";

export function Sidebar({ onNavigate, role }: { onNavigate?: () => void; role: Role }) {
  const t = useTranslations();
  const pathname = usePathname();
  const Brand = BRAND_ICON;

  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <div className="flex items-center gap-2 px-2 py-3 font-semibold">
        <Brand className="text-brand-text size-5" aria-hidden />
        <span translate="no">{t("app.name")}</span>
      </div>
      <nav className="flex flex-col gap-1" aria-label={t("app.name")}>
        {NAV_ITEMS.filter(
          (item) =>
            (item.href !== "/users" || canManageUsers(role)) &&
            (item.href !== "/year-close" || canCloseYear(role)),
        ).map(({ href, labelKey, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {t(`nav.${labelKey}`)}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
