"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/components/editable-table";
import { userWithRole } from "@/lib/auth/dal";
import { mapDbError } from "@/lib/data/action-errors";
import { createClient } from "@/lib/supabase/server";

const ADMIN = ["admin"] as const;
const fraction = z.number().finite().min(0).max(1);

const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  tradeName: z.string().trim().max(100).nullable(),
  safetyClass: z.enum(["A1", "A2L", "A2", "A3"]).nullable(),
  category: z.enum(["HFC", "HFO", "HC", "Others"]),
  isStock: z.boolean(),
  splitEuCn: z.boolean(),
  defaultEuPct: fraction.nullable(),
  gwp: z.number().finite().min(0).nullable(),
  stdCost: z.number().finite().min(0).nullable(),
  stockOrder: z.number().int().min(0).max(1000).nullable(),
  aerosolGradeId: z.uuid().nullable(),
});

export async function saveProduct(input: unknown, isNew: boolean): Promise<ActionResult> {
  if (!(await userWithRole(ADMIN))) return { ok: false, error: "forbidden" };
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const p = parsed.data;
  if (!isNew && p.aerosolGradeId === p.id) return { ok: false, error: "invalid" };

  const values = {
    name: p.name,
    trade_name: p.tradeName,
    safety_class: p.safetyClass,
    category: p.category,
    is_stock: p.isStock,
    split_eu_cn: p.splitEuCn,
    default_eu_pct: p.defaultEuPct,
    gwp_ar4: p.gwp,
    std_cost_eur_kg: p.stdCost,
    stock_order: p.stockOrder,
    aerosol_grade_product_id: p.aerosolGradeId,
  };
  const supabase = await createClient();
  const { error } = isNew
    ? await supabase.from("products").insert(values)
    : await supabase.from("products").update(values).eq("id", p.id);
  if (error) return { ok: false, error: mapDbError(error) };
  revalidatePath("/products");
  return { ok: true };
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  if (!(await userWithRole(ADMIN))) return { ok: false, error: "forbidden" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) return { ok: false, error: mapDbError(error, "delete") };
  revalidatePath("/products");
  return { ok: true };
}

const recipeSchema = z.object({
  productId: z.uuid(),
  items: z
    .array(z.object({ componentId: z.uuid(), share: fraction }))
    .max(40)
    .refine((items) => new Set(items.map((i) => i.componentId)).size === items.length)
    .refine((items) => items.reduce((a, i) => a + i.share, 0) <= 1 + 1e-6),
});

/** Replaces the recipe in one transaction (SQL function set_recipe); the sum can't exceed 100 %. */
export async function saveRecipe(input: unknown): Promise<ActionResult> {
  if (!(await userWithRole(ADMIN))) return { ok: false, error: "forbidden" };
  const parsed = recipeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { productId, items } = parsed.data;
  if (items.some((i) => i.componentId === productId)) return { ok: false, error: "invalid" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_recipe", {
    p_product_id: productId,
    p_items: items.map((i) => ({ component_id: i.componentId, share: i.share })),
  });
  if (error) return { ok: false, error: mapDbError(error) };
  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  return { ok: true };
}
