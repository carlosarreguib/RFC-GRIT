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

export function UserMenu({ user }: { user: ShellUser }) {
  const t = useTranslations();
  return (
    <div className="flex items-center gap-3" aria-label={t("auth.userMenu")}>
      <Link
        href="/account"
        className="hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1 text-sm"
      >
        <UserRound className="size-4" aria-hidden />
        <span className="hidden sm:inline">{user.fullName || user.email}</span>
        <Badge variant="secondary">{t(`users.roles.${user.role}`)}</Badge>
      </Link>
      <form action={signOut}>
        <button
          type="submit"
          className="text-muted-foreground hover:bg-muted hover:text-foreground flex items-center gap-1 rounded-md px-2 py-1 text-sm"
        >
          <LogOut className="size-4" aria-hidden />
          <span className="hidden sm:inline">{t("auth.signOut")}</span>
        </button>
      </form>
    </div>
  );
}
