"use server";

import { z } from "zod";
import type { ActionResult } from "@/components/editable-table";
import { userWithRole } from "@/lib/auth/dal";
import { mapDbError } from "@/lib/data/action-errors";
import { createClient } from "@/lib/supabase/server";

const ADMIN = ["admin"] as const;
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const fraction = z.number().finite().min(0).max(1);

async function guarded<T>(
  input: unknown,
  schema: z.ZodType<T>,
  run: (
    data: T,
    supabase: Awaited<ReturnType<typeof createClient>>,
  ) => Promise<{ code?: string } | null>,
  op: "write" | "delete" = "write",
): Promise<ActionResult> {
  if (!(await userWithRole(ADMIN))) return { ok: false, error: "forbidden" };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const error = await run(parsed.data, await createClient());
  return error ? { ok: false, error: mapDbError(error, op) } : { ok: true };
}

export async function saveSettings(input: unknown): Promise<ActionResult> {
  return guarded(
    input,
    z.object({
      openingDate: iso,
      currentMonthOverride: iso.nullable(),
      pipelineThreshold: fraction.nullable(),
    }),
    async (d, supabase) =>
      (
        await supabase
          .from("settings")
          .update({
            opening_date: d.openingDate,
            current_month_override: d.currentMonthOverride,
            pipeline_threshold: d.pipelineThreshold,
          })
          .eq("id", 1)
      ).error,
  );
}

export async function saveQuota(input: unknown): Promise<ActionResult> {
  return guarded(
    input,
    z.object({
      year: z.number().int().min(2020).max(2040),
      quota: z.number().finite().min(0).nullable(),
    }),
    async (d, supabase) =>
      (await supabase.from("quotas").upsert({ year: d.year, quota_tco2eq: d.quota })).error,
  );
}

export async function saveStatus(input: unknown, isNew: boolean): Promise<ActionResult> {
  return guarded(
    input,
    z.object({
      name: z.string().trim().min(1).max(60),
      basis: z.enum(["Pipeline", "Forecast", "Confirmed", "Lost"]),
      probability: fraction,
    }),
    async (d, supabase) =>
      (isNew
        ? await supabase
            .from("statuses")
            .insert({ name: d.name, basis: d.basis, probability: d.probability })
        : await supabase
            .from("statuses")
            .update({ basis: d.basis, probability: d.probability })
            .eq("name", d.name)
      ).error,
  );
}

export async function deleteStatus(name: string): Promise<ActionResult> {
  return guarded(
    name,
    z.string().min(1),
    async (n, supabase) => (await supabase.from("statuses").delete().eq("name", n)).error,
    "delete",
  );
}

export async function saveMarket(input: unknown, isNew: boolean): Promise<ActionResult> {
  return guarded(
    input,
    z.object({
      name: z.string().trim().min(1).max(60),
      channel: z.enum(["Integration", "Distribution"]),
    }),
    async (d, supabase) =>
      (isNew
        ? await supabase.from("markets").insert({ name: d.name, channel: d.channel })
        : await supabase.from("markets").update({ channel: d.channel }).eq("name", d.name)
      ).error,
  );
}

export async function deleteMarket(name: string): Promise<ActionResult> {
  return guarded(
    name,
    z.string().min(1),
    async (n, supabase) => (await supabase.from("markets").delete().eq("name", n)).error,
    "delete",
  );
}

export async function saveRep(input: unknown, isNew: boolean): Promise<ActionResult> {
  return guarded(
    input,
    z.object({
      id: z.string().min(1),
      code: z.string().trim().min(1).max(20),
      name: z.string().trim().max(120).nullable(),
      active: z.boolean(),
    }),
    async (d, supabase) =>
      (isNew
        ? await supabase.from("reps").insert({ code: d.code, name: d.name, active: d.active })
        : await supabase
            .from("reps")
            .update({ code: d.code, name: d.name, active: d.active })
            .eq("id", d.id)
      ).error,
  );
}

export async function saveIncoterm(input: unknown): Promise<ActionResult> {
  return guarded(
    input,
    z.object({
      code: z
        .string()
        .trim()
        .min(2)
        .max(10)
        .transform((s) => s.toUpperCase()),
    }),
    async (d, supabase) => (await supabase.from("incoterms").insert({ code: d.code })).error,
  );
}

export async function deleteIncoterm(code: string): Promise<ActionResult> {
  return guarded(
    code,
    z.string().min(1),
    async (c, supabase) => (await supabase.from("incoterms").delete().eq("code", c)).error,
    "delete",
  );
}
