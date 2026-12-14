"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isLocale, LOCALE_COOKIE } from "./config";

/** Cookie (fallback, also for the login page) + the signed-in user's profile (main store). */
export async function setLocale(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) {
      await supabase.from("profiles").update({ locale }).eq("id", data.claims.sub);
    }
  } catch {
    // no session / profile: the cookie is enough
  }
  revalidatePath("/", "layout");
}
