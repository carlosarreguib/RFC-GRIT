import "server-only";
import { cache } from "react";
import {
  resolveCurrentMonth,
  runEngine,
  todayInBusinessZone,
  type EngineResult,
} from "@/engine";
import { createClient } from "@/lib/supabase/server";
import { loadEngineInput } from "./load-engine-input";

/**
 * Loads every input table with the signed-in user's session (RLS: all roles read everything),
 * runs the engine and memoizes the result for the current request. Pages and route handlers
 * re-run it after every write because Next does not cache them across requests.
 */
export const getEngineResult = cache(async (): Promise<EngineResult> => {
  const supabase = await createClient();
  const input = await loadEngineInput(supabase);
  const currentMonth = resolveCurrentMonth(
    input.settings.currentMonthOverride ?? null,
    todayInBusinessZone(new Date()),
  );
  return runEngine(input, { currentMonth });
});

/** Companies / reps / incoterms are master data the grids need as dropdown options. */
export async function loadGridLists() {
  const supabase = await createClient();
  const [companies, reps, incoterms] = await Promise.all([
    supabase.from("companies").select("name, role").order("name"),
    supabase.from("reps").select("code").eq("active", true).order("code"),
    supabase.from("incoterms").select("code").order("code"),
  ]);
  return {
    companies: (companies.data ?? []).map((c) => ({ name: c.name, role: c.role })),
    reps: (reps.data ?? []).map((r) => r.code),
    incoterms: (incoterms.data ?? []).map((i) => i.code),
  };
}
