import "server-only";
import { cache } from "react";
import {
  resolveCurrentMonth,
  runEngine,
  todayInBusinessZone,
  type EngineResult,
} from "@/engine";
import { getCurrentUser } from "@/lib/auth/dal";
import { dataClient } from "@/lib/supabase/data-client";
import { createClient } from "@/lib/supabase/server";
import { loadEngineInput } from "./load-engine-input";

/**
 * The last engine result of this server instance, with the data version it was computed from.
 * `data_version()` (one cheap round trip) says whether any input table changed since; if not,
 * the ~10 paginated reads and the engine run are skipped. Every signed-in user reads the same
 * data (RLS), so the result can be shared; the version call itself needs a valid session.
 */
let memo: { key: string; result: Promise<EngineResult> } | null = null;

async function compute(
  supabase: Parameters<typeof loadEngineInput>[0],
): Promise<EngineResult> {
  const input = await loadEngineInput(supabase);
  const currentMonth = resolveCurrentMonth(
    input.settings.currentMonthOverride ?? null,
    todayInBusinessZone(new Date()),
  );
  return runEngine(input, { currentMonth });
}

/**
 * Loads every input table with the signed-in user's session (RLS: all roles read everything),
 * runs the engine and memoizes the result for the current request and, while no input table
 * changes (`data_version`), across requests. Without the version function (migration not
 * applied) it simply recomputes on every request.
 */
export const getEngineResult = cache(async (): Promise<EngineResult> => {
  // the quote-only role reads no table: the server computes for them with the privileged client
  const user = await getCurrentUser();
  const supabase = user ? await dataClient(user.role) : await createClient();
  const { data: version, error } = await supabase.rpc("data_version");
  if (error || !version) return compute(supabase);

  // the month of "today" is part of the key: the current month changes without any data change
  const key = `${version}|${todayInBusinessZone(new Date()).slice(0, 7)}`;
  if (memo?.key === key) return memo.result;
  const result = compute(supabase);
  memo = { key, result };
  result.catch(() => {
    if (memo?.result === result) memo = null;
  });
  return result;
});

/** Companies / reps / incoterms are master data the grids need as dropdown options. */
export async function loadGridLists() {
  const supabase = await createClient();
  const [companies, reps, incoterms] = await Promise.all([
    supabase.from("companies").select("name, role, default_channel").order("name"),
    supabase.from("reps").select("code").eq("active", true).order("code"),
    supabase.from("incoterms").select("code").order("code"),
  ]);
  return {
    companies: (companies.data ?? []).map((c) => ({
      name: c.name,
      role: c.role,
      defaultChannel: c.default_channel,
    })),
    reps: (reps.data ?? []).map((r) => r.code),
    incoterms: (incoterms.data ?? []).map((i) => i.code),
  };
}
