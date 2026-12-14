"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { userWithRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

const schema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .nullable();

/** Simulates another "current month" for everybody (= settings.current_month_override). Admin only. */
export async function setCurrentMonthOverride(yearMonth: string | null): Promise<{ ok: boolean }> {
  if (!(await userWithRole(["admin"]))) return { ok: false };
  const parsed = schema.safeParse(yearMonth);
  if (!parsed.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase
    .from("settings")
    .update({ current_month_override: parsed.data ? `${parsed.data}-01` : null })
    .eq("id", 1);
  if (error) return { ok: false };
  revalidatePath("/", "layout");
  return { ok: true };
}
