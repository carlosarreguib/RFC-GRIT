"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { GritMark } from "@/components/brand/grit-logo";
import { LanguageSwitcher } from "./language-switcher";
import { Sidebar } from "./sidebar";
import { StockAlertsBanner } from "./stock-alerts-banner";
import { isQuoteOnly } from "@/lib/permissions";
import { UserMenu, type ShellUser } from "./user-menu";

export function AppShell({ children, user }: { children: React.ReactNode; user: ShellUser }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  // the mobile drawer closes with Escape (and on navigation, through `onNavigate`)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="flex min-h-screen flex-col">
      <div
        aria-hidden
        className="from-brand-green via-brand-green-light to-brand-lime h-1 shrink-0 bg-gradient-to-r"
      />
      <div className="flex flex-1">
        <a
          href="#main"
          className="bg-background text-foreground focus-visible:ring-ring sr-only z-50 rounded-md border px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:ring-2"
        >
          {t("header.skip")}
        </a>
        {/* full-height column (background + border); the menu inside stays in view while scrolling */}
        <div className="bg-sidebar hidden w-60 shrink-0 border-r md:block">
          <aside className="sticky top-0 h-svh overflow-y-auto">
            <Sidebar role={user.role} />
          </aside>
        </div>

        {open && (
          <div className="fixed inset-0 z-40 md:hidden">
            <button
              type="button"
              aria-label={t("header.closeMenu")}
              className="animate-in fade-in absolute inset-0 bg-black/40 duration-200"
              onClick={() => setOpen(false)}
            />
            <aside className="bg-sidebar animate-in slide-in-from-left absolute inset-y-0 left-0 w-64 overflow-y-auto shadow-lg duration-200">
              <Sidebar role={user.role} onNavigate={() => setOpen(false)} />
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 items-center gap-2 border-b px-3 sm:px-4">
            <button
              type="button"
              className="hover:bg-muted focus-visible:ring-ring/50 -ml-1 rounded-md p-2 outline-none focus-visible:ring-2 md:hidden"
              aria-label={open ? t("header.closeMenu") : t("header.openMenu")}
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            <Link
              href={isQuoteOnly(user.role) ? "/quotes" : "/dashboard"}
              className="focus-visible:ring-ring/50 flex items-center gap-2 rounded-md outline-none focus-visible:ring-2 md:hidden"
            >
              <GritMark className="size-7" />
              <span translate="no" className="text-sm font-semibold">
                {t("app.name")}
              </span>
            </Link>
            <div className="ml-auto flex items-center gap-2 sm:gap-4">
              <LanguageSwitcher />
              <UserMenu user={user} />
            </div>
          </header>
          <main id="main" tabIndex={-1} className="flex-1 p-4 outline-none sm:p-6">
            {!isQuoteOnly(user.role) && <StockAlertsBanner />}
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
