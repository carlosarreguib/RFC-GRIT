import "server-only";
import { quotaTable, type EngineResult, type Product, type QuoteCost } from "@/engine";
import { getEngineResult } from "@/lib/data/engine-cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Role } from "@/lib/permissions";
import { dataClient } from "@/lib/supabase/data-client";
import type { Database } from "@/types/database";

/** Everything the quotation calculator needs (DOMAIN_RULES §12). Serializable: goes to the client. */
export interface QuoteContext {
  products: Product[];
  productIds: Record<string, string>;
  /** product name → cost of the quotation cost table */
  costs: Record<string, QuoteCost>;
  customers: Array<{ id: string; name: string; market: string | null; country: string | null }>;
  incoterms: string[];
  formats: Array<{ code: string; labelEs: string; labelEn: string; depositEur: number }>;
  feePerTonne: number;
  igfPerTonne: number;
  freightEur: number;
  freightFreeFromKg: number;
  /** company's general terms of sale per offer language */
  terms: { es: string; en: string };
  /** year → F-Gas quota left (tCO2eq) before this offer; null = no quota set */
  quotaRemaining: Record<number, number | null>;
  currentMonth: string;
  /** quote-only role: no costs, margins, CN split or quota reach the browser */
  limited: boolean;
}

export interface SavedQuote {
  id: string;
  number: string;
  companyId: string;
  company: string;
  language: "es" | "en";
  incoterm: string | null;
  place: string | null;
  expectedDate: string;
  notes: string | null;
  createdAt: string;
  createdBy: string | null;
  freightEur: number;
  terms: string | null;
  lines: Array<{
    product: string;
    formatCode: string | null;
    /** kg */
    qty: number;
    /** null on offers saved before packages existed (none in production) */
    packages: number | null;
    kgPerPackage: number | null;
    /** gas price per kg */
    gasPrice: number;
    chargeFee: boolean;
    feeKg: number;
    chargeIgf: boolean;
    igfKg: number;
    royalty: number;
    containers: number;
    costPerContainer: number;
    cnSplit: Record<string, number>;
    aerosolPct: number | null;
    saleId: string | null;
    saleStatus: string | null;
  }>;
}

const fractionMap = (j: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (j && typeof j === "object" && !Array.isArray(j))
    for (const [k, v] of Object.entries(j)) if (typeof v === "number") out[k] = v;
  return out;
};

export async function loadQuoteCosts(
  supabase: SupabaseClient<Database>,
  productName: Map<string, string>,
): Promise<Record<string, QuoteCost>> {
  const { data, error } = await supabase
    .from("quote_costs")
    .select("product_id, cost_eu, cost_cn");
  if (error) throw new Error(error.message);
  const out: Record<string, QuoteCost> = {};
  for (const c of data ?? []) {
    const name = productName.get(c.product_id);
    if (name)
      out[name] = { costEu: c.cost_eu, costCn: c.cost_cn };
  }
  return out;
}

/** F-Gas quota left per year: annual quota − counted CN quota already planned (§5.5). */
function quotaRemaining(r: EngineResult): Record<number, number | null> {
  const year = Number(r.currentMonth.slice(0, 4));
  const out: Record<number, number | null> = {};
  for (let y = year; y <= year + 3; y++) {
    const t = quotaTable(r.movements, y, r.input.settings);
    out[y] = t.remaining;
  }
  return out;
}

export async function loadQuoteContext(role: Role): Promise<QuoteContext> {
  const limited = role === "cotizador";
  const supabase = await dataClient(role);
  const [r, products, companies, incoterms, formats, settings] = await Promise.all([
    getEngineResult(),
    supabase.from("products").select("id, name"),
    supabase
      .from("companies")
      .select("id, name, role, market, country")
      .in("role", ["Customer", "Both"])
      .order("name"),
    supabase.from("incoterms").select("code").order("code"),
    supabase
      .from("packaging_formats")
      .select("code, label_es, label_en, deposit_eur")
      .eq("active", true)
      .order("sort"),
    supabase
      .from("settings")
      .select(
        "quota_fee_eur_per_t, igf_eur_per_t, freight_eur, freight_free_from_kg, sale_terms_es, sale_terms_en",
      )
      .eq("id", 1)
      .single(),
  ]);
  const productName = new Map((products.data ?? []).map((p) => [p.id, p.name]));
  return {
    products: [...r.input.products]
      .sort((a, b) => a.name.localeCompare(b.name))
      // internal cost data never goes to the quote-only role
      .map((p) => (limited ? { ...p, stdCost: null } : p)),
    productIds: Object.fromEntries((products.data ?? []).map((p) => [p.name, p.id])),
    costs: limited ? {} : await loadQuoteCosts(supabase, productName),
    customers: (companies.data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      market: c.market,
      country: c.country,
    })),
    incoterms: (incoterms.data ?? []).map((i) => i.code),
    formats: (formats.data ?? []).map((f) => ({
      code: f.code,
      labelEs: f.label_es,
      labelEn: f.label_en,
      depositEur: f.deposit_eur,
    })),
    feePerTonne: settings.data?.quota_fee_eur_per_t ?? 3,
    igfPerTonne: settings.data?.igf_eur_per_t ?? 15,
    freightEur: settings.data?.freight_eur ?? 30,
    freightFreeFromKg: settings.data?.freight_free_from_kg ?? 100,
    terms: { es: settings.data?.sale_terms_es ?? "", en: settings.data?.sale_terms_en ?? "" },
    quotaRemaining: limited ? {} : quotaRemaining(r),
    currentMonth: r.currentMonth,
    limited,
  };
}

/** Confirmed offers, newest first (with the current status of the sales they created). */
export async function loadQuotes(
  opts: { id?: string; limit?: number; viewer: { id: string; role: Role } },
): Promise<SavedQuote[]> {
  const limited = opts.viewer.role === "cotizador";
  const supabase = await dataClient(opts.viewer.role);
  let query = supabase
    .from("quotes")
    .select(
      "id, number, company_id, language, incoterm, place, expected_date, notes, created_at, created_by, freight_eur, terms, companies(name), quote_lines(position, format_code, qty, packages, kg_per_package, base_price, pass_fee, fee_kg, charge_igf, igf_kg, royalty, containers, cost_per_container, cn_split, aerosol_pct, sale_id, products(name), sales(status))",
    )
    .order("created_at", { ascending: false });
  // the quote-only role sees only the offers they made
  if (limited) query = query.eq("created_by", opts.viewer.id);
  if (opts.id) query = query.eq("id", opts.id);
  else query = query.limit(opts.limit ?? 200);
  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const creators = [...new Set((data ?? []).map((q) => q.created_by).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (creators.length) {
    const p = await supabase.from("profiles").select("id, full_name").in("id", creators);
    for (const x of p.data ?? []) if (x.full_name) names.set(x.id, x.full_name);
  }

  return (data ?? []).map((q) => ({
    id: q.id,
    number: q.number,
    companyId: q.company_id,
    company: q.companies?.name ?? "",
    language: q.language === "en" ? "en" : "es",
    incoterm: q.incoterm,
    place: q.place,
    expectedDate: q.expected_date,
    notes: q.notes,
    createdAt: q.created_at,
    createdBy: q.created_by ? (names.get(q.created_by) ?? null) : null,
    freightEur: q.freight_eur,
    terms: q.terms,
    lines: [...(q.quote_lines ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((l) => ({
        product: l.products?.name ?? "",
        formatCode: l.format_code,
        qty: l.qty,
        packages: l.packages,
        kgPerPackage: l.kg_per_package,
        gasPrice: l.base_price,
        chargeFee: l.pass_fee,
        feeKg: l.fee_kg,
        chargeIgf: l.charge_igf,
        igfKg: l.igf_kg,
        royalty: limited ? 0 : l.royalty,
        containers: limited ? 0 : l.containers,
        costPerContainer: limited ? 0 : l.cost_per_container,
        cnSplit: limited ? {} : fractionMap(l.cn_split),
        aerosolPct: l.aerosol_pct,
        saleId: l.sale_id,
        saleStatus: l.sales?.status ?? null,
      })),
  }));
}

/**
 * Cost suggestions for the quotation cost table: latest counted purchase price per product and
 * origin (R10 without std cost), and the WAC of the RFC (current month, or the opening month when
 * the current month is before the RFC year).
 */
export function costSuggestions(
  r: EngineResult,
): Record<string, { lastEu: number | null; lastCn: number | null; wacEu: number | null; wacCn: number | null }> {
  const latest = new Map<string, { date: string; price: number }>();
  for (const l of r.purchases) {
    if (l.type !== "Purchase" || !l.deliveryDate || !(l.countedKg > 0)) continue;
    if (!(typeof l.price === "number" && l.price > 0)) continue;
    const key = `${l.product}|${l.origin ?? "EU"}`;
    const prev = latest.get(key);
    if (!prev || l.deliveryDate >= prev.date) latest.set(key, { date: l.deliveryDate, price: l.price });
  }
  const months = r.rfc.months;
  const idx = Math.max(0, months.indexOf(r.currentMonth));
  const wac = (key: string) => r.rfc.rows.find((x) => x.def.key === key)?.months[idx]?.wac ?? null;

  const out: ReturnType<typeof costSuggestions> = {};
  for (const p of r.input.products) {
    out[p.name] = {
      lastEu: latest.get(`${p.name}|EU`)?.price ?? null,
      lastCn: latest.get(`${p.name}|CN`)?.price ?? null,
      wacEu: p.splitEuCn ? wac(`${p.name} EU`) : wac(p.name),
      wacCn: p.splitEuCn ? wac(`${p.name} CN`) : null,
    };
  }
  return out;
}
