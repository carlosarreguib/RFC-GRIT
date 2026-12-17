"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { GritLogo } from "@/components/brand/grit-logo";
import { canCloseYear, canManageUsers, isQuoteOnly, type Role } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, NAV_SECTIONS } from "./nav-items";

export function Sidebar({ onNavigate, role }: { onNavigate?: () => void; role: Role }) {
  const t = useTranslations();
  const pathname = usePathname();
  const quoteOnly = isQuoteOnly(role);
  const items = NAV_ITEMS.filter((item) =>
    // the quote-only role gets the quotation tool and nothing else
    quoteOnly
      ? item.href === "/quotes"
      : (item.href !== "/users" || canManageUsers(role)) &&
        (item.href !== "/year-close" || canCloseYear(role)),
  );

  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <Link
        href={quoteOnly ? "/quotes" : "/dashboard"}
        onClick={onNavigate}
        className="focus-visible:ring-ring/50 flex flex-col gap-2 rounded-md px-2 pt-2 pb-1 outline-none focus-visible:ring-2"
      >
        <GritLogo className="w-44" />
        <span
          translate="no"
          className="text-muted-foreground border-t pt-2 text-xs font-semibold tracking-wide uppercase"
        >
          {t("app.name")}
        </span>
      </Link>
      <nav className="flex flex-col gap-4" aria-label={t("app.name")}>
        {NAV_SECTIONS.map((section) => {
          const group = items.filter((i) => i.section === section);
          if (group.length === 0) return null;
          const headingId = `nav-${section}`;
          return (
            <div key={section} className="flex flex-col gap-0.5">
              <p
                id={headingId}
                className="text-muted-foreground px-2 pb-1 text-xs font-medium tracking-wide uppercase"
              >
                {t(`nav.sections.${section}`)}
              </p>
              <ul className="flex flex-col gap-0.5" aria-labelledby={headingId}>
                {group.map(({ href, labelKey, icon: Icon }) => {
                  const active = pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "focus-visible:ring-ring/50 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors duration-150 outline-none focus-visible:ring-2",
                          active
                            ? "bg-primary text-primary-foreground font-medium"
                            : "text-foreground/80 hover:bg-accent hover:text-foreground",
                        )}
                      >
                        <Icon className="size-4 shrink-0" aria-hidden />
                        {t(`nav.${labelKey}`)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
