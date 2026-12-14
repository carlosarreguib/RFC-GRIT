"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "./language-switcher";
import { Sidebar } from "./sidebar";
import { UserMenu, type ShellUser } from "./user-menu";

export function AppShell({ children, user }: { children: React.ReactNode; user: ShellUser }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside className="bg-card hidden w-60 shrink-0 border-r md:block">
        <Sidebar role={user.role} />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label={t("header.closeMenu")}
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpen(false)}
          />
          <aside className="bg-card absolute inset-y-0 left-0 w-64 shadow-lg">
            <Sidebar role={user.role} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b px-4">
          <button
            type="button"
            className="hover:bg-muted rounded-md p-2 md:hidden"
            aria-label={open ? t("header.closeMenu") : t("header.openMenu")}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <div className="ml-auto flex items-center gap-4">
            <LanguageSwitcher />
            <UserMenu user={user} />
          </div>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
