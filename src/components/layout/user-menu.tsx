"use client";

import Link from "next/link";
import { LogOut, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { signOut } from "@/lib/auth/actions";
import type { Role } from "@/lib/permissions";
import { Badge } from "@/components/ui/badge";

export interface ShellUser {
  email: string;
  fullName: string | null;
  role: Role;
}

const item =
  "focus-visible:ring-ring/50 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors duration-150 outline-none focus-visible:ring-2";

export function UserMenu({ user }: { user: ShellUser }) {
  const t = useTranslations();
  const name = user.fullName || user.email;
  return (
    <div className="flex items-center gap-1 sm:gap-2" role="group" aria-label={t("auth.userMenu")}>
      <Link href="/account" className={`${item} hover:bg-muted`} title={t("auth.account")}>
        <UserRound className="size-4 shrink-0" aria-hidden />
        <span className="hidden max-w-48 truncate sm:inline">{name}</span>
        <span className="sr-only sm:hidden">{t("auth.account")}</span>
        <Badge variant="secondary" className="hidden sm:inline-flex">
          {t(`users.roles.${user.role}`)}
        </Badge>
      </Link>
      <form action={signOut}>
        <button
          type="submit"
          className={`${item} text-muted-foreground hover:bg-muted hover:text-foreground`}
        >
          <LogOut className="size-4 shrink-0" aria-hidden />
          <span className="sr-only sm:not-sr-only">{t("auth.signOut")}</span>
        </button>
      </form>
    </div>
  );
}
