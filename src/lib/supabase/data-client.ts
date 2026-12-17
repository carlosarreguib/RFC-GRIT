import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Role } from "@/lib/permissions";
import type { Database } from "@/types/database";
import { createAdminClient } from "./admin";
import { createClient } from "./server";

/**
 * Client for server-side reads. Everybody reads with their own session (RLS) except the
 * quote-only role (`cotizador`), who has no read access to any table: for them the server reads
 * with the privileged client and must pass on only what the customer-facing offer needs.
 */
export async function dataClient(role: Role): Promise<SupabaseClient<Database>> {
  return role === "cotizador" ? createAdminClient() : await createClient();
}
