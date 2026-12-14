import "server-only";
import { z } from "zod";
import type { FieldIssue } from "@/engine";
import { getCurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

export type SaveError = "forbidden" | "invalid" | "conflict" | "notFound" | "unknownRef" | "generic";
export type SaveOutcome =
  | { ok: true; id: string; updatedAt: string }
  | { ok: false; error: SaveError; issues?: FieldIssue[] };

/** Postgres/PostgREST error → our error code. */
export function dbError(error: { code?: string } | null): SaveError {
  switch (error?.code) {
    case "42501":
      return "forbidden";
    case "23514":
    case "22P02":
    case "22007":
      return "invalid";
    case "23503":
      return "unknownRef";
    default:
      return "generic";
  }
}

export const isNewId = (id: string) => id.startsWith("new-");

/** Signed-in, active user or null. */
export async function actor() {
  return getCurrentUser();
}

const uuid = z.uuid();

type LineTable = "purchases" | "sales";

/**
 * Optimistic-concurrency update: the row is only changed if `updated_at` still equals what the
 * client loaded. Distinguishes "gone" (notFound) from "changed by someone else" (conflict).
 */
export async function updateWithConcurrency(
  table: LineTable,
  id: string,
  expectedUpdatedAt: string | null,
  values: Record<string, unknown>,
  canTouchType: (storedType: string) => boolean,
): Promise<SaveOutcome> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from(table)
    .select("type, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { ok: false, error: dbError(readError) };
  if (!current) return { ok: false, error: "notFound" };
  if (!canTouchType(current.type)) return { ok: false, error: "forbidden" };
  if (expectedUpdatedAt && current.updated_at !== expectedUpdatedAt) {
    return { ok: false, error: "conflict" };
  }

  const { data, error } = await supabase
    .from(table)
    .update(values as never)
    .eq("id", id)
    .eq("updated_at", current.updated_at)
    .select("id, updated_at");
  if (error) return { ok: false, error: dbError(error) };
  const row = data?.[0] as { id: string; updated_at: string } | undefined;
  return row ? { ok: true, id: row.id, updatedAt: row.updated_at } : { ok: false, error: "conflict" };
}

export async function insertLine(table: LineTable, values: Record<string, unknown>): Promise<SaveOutcome> {
  const supabase = await createClient();
  const { data, error } = await supabase.from(table).insert(values as never).select("id, updated_at");
  if (error) return { ok: false, error: dbError(error) };
  const row = data?.[0] as { id: string; updated_at: string } | undefined;
  return row ? { ok: true, id: row.id, updatedAt: row.updated_at } : { ok: false, error: "generic" };
}

export async function deleteWithConcurrency(
  table: LineTable,
  id: string,
  expectedUpdatedAt: string | null,
  canTouchType: (storedType: string) => boolean,
): Promise<{ ok: boolean; error?: SaveError }> {
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from(table)
    .select("type, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { ok: false, error: dbError(readError) };
  if (!current) return { ok: true }; // already gone
  if (!canTouchType(current.type)) return { ok: false, error: "forbidden" };
  if (expectedUpdatedAt && current.updated_at !== expectedUpdatedAt) return { ok: false, error: "conflict" };
  const { data, error } = await supabase
    .from(table)
    .delete()
    .eq("id", id)
    .eq("updated_at", current.updated_at)
    .select("id");
  if (error) return { ok: false, error: dbError(error) };
  return data?.length ? { ok: true } : { ok: false, error: "conflict" };
}
