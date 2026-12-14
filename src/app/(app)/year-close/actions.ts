"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { closeProposal } from "@/engine";
import { userWithRole } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { createClient } from "@/lib/supabase/server";

export type YearCloseError =
  | "forbidden"
  | "invalid"
  | "stale"
  | "exists"
  | "notUndoable"
  | "notLatest"
  | "movements"
  | "generic";

export type YearCloseResult = { ok: true } | { ok: false; error: YearCloseError };

const confirmSchema = z.object({
  /** the opening date the admin saw: protects against closing twice / a stale page */
  newOpeningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lines: z
    .array(
      z.object({
        position: z.string().min(1).max(100),
        kg: z.number().finite().min(0).max(1e9),
        cost: z.number().finite().min(0).max(1e6).nullable(),
      }),
    )
    .max(200),
  quota: z.number().finite().min(0).max(1e12).nullable(),
});

function mapError(error: { code?: string; message?: string }): YearCloseError {
  const m = error.message ?? "";
  if (error.code === "42501") return "forbidden";
  if (m.includes("openings already exist")) return "exists";
  if (m.includes("not the latest")) return "notLatest";
  if (m.includes("movements exist")) return "movements";
  if (m.includes("not undoable") || m.includes("opening date changed")) return "notUndoable";
  if (error.code === "23514" || error.code === "22P02") return "invalid";
  return "generic";
}

/** Step 4: creates the Opening lines of the new year, moves the opening date, sets the quota. */
export async function confirmYearClose(input: unknown): Promise<YearCloseResult> {
  if (!(await userWithRole(["admin"]))) return { ok: false, error: "forbidden" };
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const d = parsed.data;

  // the proposal is recomputed here: the client only decides kg and cost per position
  const proposal = closeProposal(await getEngineResult());
  if (d.newOpeningDate !== proposal.newOpeningDate) return { ok: false, error: "stale" };

  const byPosition = new Map(d.lines.map((l) => [l.position, l]));
  if (byPosition.size !== d.lines.length || byPosition.size !== proposal.items.length)
    return { ok: false, error: "invalid" };
  for (const item of proposal.items) {
    const l = byPosition.get(item.position);
    if (!l || (l.kg > 0 && l.cost === null)) return { ok: false, error: "invalid" };
  }

  const supabase = await createClient();
  const products = await supabase
    .from("products")
    .select("id, name")
    .in(
      "name",
      proposal.items.map((i) => i.product),
    );
  if (products.error) return { ok: false, error: "generic" };
  const idOf = new Map((products.data ?? []).map((p) => [p.name, p.id]));

  const lines = proposal.items.map((item) => {
    const l = byPosition.get(item.position)!;
    return {
      product_id: idOf.get(item.product),
      origin: item.origin,
      qty: l.kg,
      price: l.cost,
    };
  });
  if (lines.some((l) => !l.product_id)) return { ok: false, error: "invalid" };

  const snapshot = {
    year: proposal.year,
    new_opening_date: proposal.newOpeningDate,
    positions: proposal.items.map((item) => {
      const l = byPosition.get(item.position)!;
      return {
        position: item.position,
        proposed_kg: item.kg,
        proposed_cost: item.cost,
        final_kg: l.kg,
        final_cost: l.cost,
        negative: item.negative,
        pending: item.pending,
      };
    }),
  };

  const { error } = await supabase.rpc("close_year", {
    p_lines: lines,
    // the generated type says number: SQL null means "leave the quota as it is"
    p_quota: d.quota as number,
    p_snapshot: snapshot,
  });
  if (error) return { ok: false, error: mapError(error) };

  revalidatePath("/", "layout");
  return { ok: true };
}

/** Step 5: undo the latest close while nothing has been entered in the new year. */
export async function undoYearClose(id: unknown): Promise<YearCloseResult> {
  if (!(await userWithRole(["admin"]))) return { ok: false, error: "forbidden" };
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_year_close", { p_id: parsed.data });
  if (error) return { ok: false, error: mapError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}
