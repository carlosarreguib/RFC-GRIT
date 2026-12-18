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
      quotaFeePerTonne: z.number().finite().min(0).max(1000),
    }),
    async (d, supabase) =>
      (
        await supabase
          .from("settings")
          .update({
            opening_date: d.openingDate,
            current_month_override: d.currentMonthOverride,
            pipeline_threshold: d.pipelineThreshold,
            quota_fee_eur_per_t: d.quotaFeePerTonne,
          })
          .eq("id", 1)
      ).error,
  );
}

/** Offer parameters (DOMAIN_RULES §12): IGF rate and default freight. */
export async function saveOfferSettings(input: unknown): Promise<ActionResult> {
  return guarded(
    input,
    z.object({
      igfPerTonne: z.number().finite().min(0).max(1000),
      freightEur: z.number().finite().min(0).max(1e5),
      freightFreeFromKg: z.number().finite().min(0).max(1e6),
    }),
    async (d, supabase) =>
      (
        await supabase
          .from("settings")
          .update({
            igf_eur_per_t: d.igfPerTonne,
            freight_eur: d.freightEur,
            freight_free_from_kg: d.freightFreeFromKg,
          })
          .eq("id", 1)
      ).error,
  );
}

/** Company's general terms and conditions of sale, per offer language (DOMAIN_RULES §12). */
export async function saveSaleTerms(input: unknown): Promise<ActionResult> {
  return guarded(
    input,
    z.object({ es: z.string().max(8000), en: z.string().max(8000) }),
    async (d, supabase) =>
      (
        await supabase
          .from("settings")
          .update({ sale_terms_es: d.es.trim(), sale_terms_en: d.en.trim() })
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

export async function saveFormat(input: unknown, isNew: boolean): Promise<ActionResult> {
  return guarded(
    input,
    z.object({
      code: z
        .string()
        .trim()
        .min(1)
        .max(20)
        .transform((c) => c.toUpperCase()),
      labelEs: z.string().trim().min(1).max(80),
      labelEn: z.string().trim().min(1).max(80),
      depositEur: z.number().finite().min(0).max(1e5),
      active: z.boolean(),
      sort: z.number().int().min(0).max(1000),
    }),
    async (d, supabase) => {
      const row = {
        label_es: d.labelEs,
        label_en: d.labelEn,
        deposit_eur: d.depositEur,
        active: d.active,
        sort: d.sort,
      };
      return (
        isNew
          ? await supabase.from("packaging_formats").insert({ code: d.code, ...row })
          : await supabase.from("packaging_formats").update(row).eq("code", d.code)
      ).error;
    },
  );
}

export async function deleteFormat(code: string): Promise<ActionResult> {
  return guarded(
    code,
    z.string().min(1),
    async (c, supabase) => (await supabase.from("packaging_formats").delete().eq("code", c)).error,
    "delete",
  );
}
