import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";
import { publicSupabaseEnv } from "./env";

/** Supabase client for Client Components (user session, RLS applies). */
export function createClient() {
  const { url, key } = publicSupabaseEnv();
  return createBrowserClient<Database>(url, key);
}
