"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { createClient } from "@/lib/supabase/server";
import { loginSchema, newPasswordSchema, emailSchema } from "./schemas";
import { safeNextPath } from "./safe-redirect";

export type AuthErrorCode =
  | "invalidCredentials"
  | "inactive"
  | "invalidEmail"
  | "passwordShort"
  | "passwordMismatch"
  | "generic"
  | "callback"
  | "rateLimited";

export interface FormState {
  error?: AuthErrorCode;
  success?: boolean;
}

async function setLocaleCookie(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}

/** Public origin of the request (works locally and on Vercel; must be in Supabase's redirect allow-list). */
async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : (process.env.APP_URL ?? "http://localhost:3000");
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) return { error: "invalidCredentials" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (error?.code === "user_banned") return { error: "inactive" };
    return { error: error?.status === 429 ? "rateLimited" : "invalidCredentials" };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("locale, active")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    return { error: "inactive" };
  }
  await setLocaleCookie(profile.locale);

  // Redirect here (not via the proxy) so the URL matches the page that is shown.
  if (data.user.user_metadata?.must_change_password === true) redirect("/account?force=1");
  redirect(safeNextPath(formData.get("next")));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Always answers "sent" (no user enumeration). */
export async function requestPasswordReset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = emailSchema.safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { error: "invalidEmail" };

  const supabase = await createClient();
  const origin = await requestOrigin();
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });
  if (error?.status === 429) return { error: "rateLimited" };
  return { success: true };
}

/** Sets a new password for the signed-in user (recovery link, forced change or voluntary change). */
export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({
    password: String(formData.get("password") ?? ""),
    confirm: String(formData.get("confirm") ?? ""),
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { error: first?.message === "passwordMismatch" ? "passwordMismatch" : "passwordShort" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
    data: { must_change_password: false },
  });
  if (error) return { error: "generic" };
  await supabase.auth.refreshSession(); // new JWT without the must_change_password flag
  redirect("/dashboard");
}
