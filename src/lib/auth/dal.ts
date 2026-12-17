import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Locale } from "@/i18n/config";
import type { Role } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string | null;
  role: Role;
  repId: string | null;
  /** code of the user's sales rep (e.g. "FM"), if any */
  repCode: string | null;
  locale: Locale;
}

/**
 * Data Access Layer: the verified user (JWT claims checked by Supabase) + their active profile.
 * Returns null when there is no session or the profile is missing/disabled (RLS hides the
 * profile of an inactive user). Memoized per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, rep_id, locale, active, rep:reps(code)")
    .eq("id", claims.sub)
    .maybeSingle();
  if (!profile || !profile.active) return null;

  return {
    id: profile.id,
    email: typeof claims.email === "string" ? claims.email : "",
    fullName: profile.full_name,
    role: profile.role,
    repId: profile.rep_id,
    repCode: profile.rep?.code ?? null,
    locale: profile.locale === "en" ? "en" : "es",
  };
});

/**
 * Signed-in, active user. The quote-only role (`cotizador`) is sent to the quotation tool unless the
 * page is one of theirs (`allowQuoteOnly`: the shell, the quotation tool and the account page).
 */
export async function requireUser(opts: { allowQuoteOnly?: boolean } = {}): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role === "cotizador" && !opts.allowQuoteOnly) redirect("/quotes");
  return user;
}

/** For Server Actions / pages: the caller must have one of `roles`. Returns null otherwise. */
export async function userWithRole(roles: readonly Role[]): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  return user && roles.includes(user.role) ? user : null;
}
