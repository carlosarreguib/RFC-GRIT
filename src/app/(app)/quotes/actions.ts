"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/components/editable-table";
import { quoteLine, saleEuPct, validateSale, validationEnv, type QuoteCost } from "@/engine";
import { userWithRole } from "@/lib/auth/dal";
import { mapDbError } from "@/lib/data/action-errors";
import { getEngineResult } from "@/lib/data/engine-cache";
import { loadQuoteCosts } from "@/lib/data/quotes";
import { dataClient } from "@/lib/supabase/data-client";
import { createClient } from "@/lib/supabase/server";
import { quotePayloadSchema, type QuotePayload } from "./schema";

export type ConfirmQuoteError =
  "forbidden" | "invalid" | "noLines" | "noMarket" | "missingCost" | "aerosol" | "generic";
export type ConfirmQuoteResult =
  | { ok: true; id: string; number: string }
  | { ok: false; error: ConfirmQuoteError; product?: string };

/**
 * Confirms an offer (DOMAIN_RULES §12): the server recomputes every line with the engine (the
 * client only decides the inputs), checks that each future Sale is valid and calls
 * `confirm_quote`, which writes the quote, its lines and one Quotation sale per line in one
 * transaction.
 */
export async function confirmQuote(input: unknown): Promise<ConfirmQuoteResult> {
  const user = await userWithRole(["admin", "comercial", "cotizador"]);
  if (!user) return { ok: false, error: "forbidden" };
  const parsed = quotePayloadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const d: QuotePayload = parsed.data;
  const lines = d.lines.filter((l) => l.include);
  if (lines.length === 0) return { ok: false, error: "noLines" };

  // reads: the quote-only role has no table access, the server reads for them (see dataClient)
  const reader = await dataClient(user.role);
  const supabase = await createClient();
  const [r, productRows, company, settings] = await Promise.all([
    getEngineResult(),
    reader.from("products").select("id, name"),
    reader.from("companies").select("id, name, market").eq("id", d.header.companyId).maybeSingle(),
    reader.from("settings").select("quota_fee_eur_per_t, igf_eur_per_t").eq("id", 1).single(),
  ]);
  if (!company.data) return { ok: false, error: "invalid" };
  if (!company.data.market) return { ok: false, error: "noMarket" };
  const productName = new Map((productRows.data ?? []).map((p) => [p.id, p.name]));
  const productId = new Map((productRows.data ?? []).map((p) => [p.name, p.id]));
  const costs = new Map<string, QuoteCost>(
    Object.entries(await loadQuoteCosts(reader, productName)),
  );
  const params = {
    feePerTonne: settings.data?.quota_fee_eur_per_t ?? 3,
    igfPerTonne: settings.data?.igf_eur_per_t ?? 15,
  };
  const env = validationEnv(r.input.products, r.input.statuses);

  const out = [];
  for (const raw of lines) {
    const l = { ...raw, qty: raw.packages * raw.kgPerPackage };
    if (!r.ctx.products.has(l.product) || !productId.has(l.product))
      return { ok: false, error: "invalid" };
    const res = quoteLine(l, r.ctx.products, costs, params);
    if (res.costKg === null) return { ok: false, error: "missingCost", product: l.product };
    const euPct = saleEuPct(res, r.ctx.products);
    const issues = validateSale(
      {
        id: "new",
        type: "Sale",
        rep: null,
        date: d.header.expectedDate,
        product: l.product,
        reclaimed: false,
        qty: l.qty,
        market: company.data.market,
        customer: company.data.name,
        price: res.priceKg,
        incoterm: d.header.incoterm,
        status: "Quotation",
        prob: null,
        euPct,
        aerosolPct: l.aerosolPct,
        notes: null,
      },
      env,
    );
    if (issues.some((i) => i.field === "aerosolPct"))
      return { ok: false, error: "aerosol", product: l.product };
    if (issues.length) return { ok: false, error: "invalid", product: l.product };
    out.push({
      product_id: productId.get(l.product),
      format_code: l.formatCode,
      qty: l.qty,
      packages: l.packages,
      kg_per_package: l.kgPerPackage,
      base_price: l.gasPrice,
      pass_fee: l.chargeFee,
      fee_kg: res.feeKg,
      charge_igf: l.chargeIgf && res.igfKg > 0,
      igf_kg: res.igfKg,
      // the Sale gets gas + EU fee when charged; the IGF is a tax, not revenue
      price: res.priceKg,
      cost_kg: res.costKg,
      royalty: l.royalty,
      containers: l.containers,
      cost_per_container: l.costPerContainer,
      cn_split: Object.fromEntries(
        res.components.filter((c) => c.canCn).map((c) => [c.component, c.cnPct]),
      ),
      eu_pct: euPct,
      aerosol_pct:
        env.recipeHasZe(l.product) && !env.zeProducts.has(l.product) ? l.aerosolPct : null,
      profit_kg: res.profitKg,
      tco2eq: res.tco2eq,
      profit_cn: res.profitCn,
    });
  }

  const { data, error } = await supabase.rpc("confirm_quote", {
    p_header: {
      company_id: d.header.companyId,
      language: d.header.language,
      incoterm: d.header.incoterm,
      place: d.header.place,
      expected_date: d.header.expectedDate,
      notes: d.header.notes,
      freight_eur: d.header.freightEur,
      terms: d.header.terms,
    },
    p_lines: out,
  });
  if (error) {
    const m = error.message ?? "";
    if (error.code === "42501") return { ok: false, error: "forbidden" };
    if (m.includes("without market")) return { ok: false, error: "noMarket" };
    if (m.includes("no lines")) return { ok: false, error: "noLines" };
    return { ok: false, error: error.code === "23514" ? "invalid" : "generic" };
  }
  const res = data as { id: string; number: string };
  revalidatePath("/", "layout");
  return { ok: true, id: res.id, number: res.number };
}

const nonNeg = z.number().finite().min(0).max(1e6).nullable();

/** Quotation cost table (admin): one row per product. */
export async function saveQuoteCost(input: unknown): Promise<ActionResult> {
  if (!(await userWithRole(["admin"]))) return { ok: false, error: "forbidden" };
  const parsed = z
    .object({
      productId: z.string().uuid(),
      costEu: nonNeg,
      costCn: nonNeg,
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("quote_costs").upsert({
    product_id: d.productId,
    cost_eu: d.costEu,
    cost_cn: d.costCn,
  });
  if (error) return { ok: false, error: mapDbError(error, "write") };
  revalidatePath("/quotes", "layout");
  return { ok: true };
}
