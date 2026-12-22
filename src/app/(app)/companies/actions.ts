"use server";

import { z } from "zod";
import type { ActionResult } from "@/components/editable-table";
import { userWithRole } from "@/lib/auth/dal";
import { mapDbError } from "@/lib/data/action-errors";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(200),
  role: z.enum(["Customer", "Supplier", "Both"]).nullable(),
  market: z.string().min(1).max(50).nullable(),
  default_channel: z.enum(["Integration", "Distribution"]).nullable(),
  country: z.string().trim().min(1).max(100).nullable(),
});

/** admin, compras and comercial maintain companies (PLAN, permission matrix). */
const WRITERS = ["admin", "compras", "comercial"] as const;

export async function saveCompany(input: unknown, isNew: boolean): Promise<ActionResult> {
  if (!(await userWithRole(WRITERS))) return { ok: false, error: "forbidden" };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { id, name, role, market, default_channel, country } = parsed.data;

  const supabase = await createClient();
  const { error } = isNew
    ? await supabase.from("companies").insert({ name, role, market, default_channel, country })
    : await supabase
        .from("companies")
        .update({ name, role, market, default_channel, country })
        .eq("id", id);
  return error ? { ok: false, error: mapDbError(error) } : { ok: true };
}

export async function deleteCompany(id: string): Promise<ActionResult> {
  if (!(await userWithRole(WRITERS))) return { ok: false, error: "forbidden" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("companies").delete().eq("id", id);
  return error ? { ok: false, error: mapDbError(error, "delete") } : { ok: true };
}
