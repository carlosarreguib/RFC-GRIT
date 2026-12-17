import { NextResponse, type NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { quotePayloadSchema } from "@/app/(app)/quotes/schema";
import { getCurrentUser } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { loadQuotes } from "@/lib/data/quotes";
import { exportContext, fileResponse, PDF_TYPE } from "@/lib/export/handlers";
import { offerPdf } from "@/lib/export/pdf/quote-pdf";
import {
  buildOffer,
  offerCtx,
  offerFileName,
  offerWorkbook,
  type OfferDoc,
  type OfferLineInput,
} from "@/lib/export/quote-doc";
import { XLSX_TYPE } from "@/lib/export/xlsx";
import { canEditQuotes } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const json = (error: string, status: number) => NextResponse.json({ error }, { status });

async function offerData() {
  const supabase = await createClient();
  const [r, formats, settings] = await Promise.all([
    getEngineResult(),
    supabase.from("packaging_formats").select("code, label_es, label_en"),
    supabase.from("settings").select("quota_fee_eur_per_t").eq("id", 1).single(),
  ]);
  return {
    supabase,
    products: new Map(r.input.products.map((p) => [p.name, p])),
    formats: (formats.data ?? []).map((f) => ({
      code: f.code,
      labelEs: f.label_es,
      labelEn: f.label_en,
    })),
    feePerTonne: settings.data?.quota_fee_eur_per_t ?? 3,
  };
}

async function render(doc: OfferDoc, format: "pdf" | "xlsx") {
  const user = await getCurrentUser();
  const tr = await getTranslations({ locale: doc.language });
  const ctx = offerCtx(doc, await exportContext(user!), (key, values) =>
    tr(key as never, values as never),
  );
  const body = format === "pdf" ? await offerPdf(doc, ctx) : await offerWorkbook(doc, ctx);
  return fileResponse({
    body,
    type: format === "pdf" ? PDF_TYPE : XLSX_TYPE,
    filename: offerFileName(doc, ctx.stamp, format),
  });
}

/** Confirmed offer: GET /api/export/quote?id=<uuid>&format=pdf|xlsx (as it was confirmed). */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return json("unauthorized", 401);
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!z.string().uuid().safeParse(id).success) return json("invalid", 400);
  const format = request.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";
  const [q] = await loadQuotes({ id });
  if (!q) return json("not_found", 404);
  const { supabase, products, formats, feePerTonne } = await offerData();
  const company = await supabase.from("companies").select("country").eq("id", q.companyId).single();
  const doc = buildOffer(
    {
      number: q.number,
      language: q.language,
      customer: q.company,
      country: company.data?.country ?? null,
      incoterm: q.incoterm,
      place: q.place,
      expectedDate: q.expectedDate,
      notes: q.notes,
    },
    q.lines,
    products,
    formats,
    feePerTonne,
    q.lines.map((l) => l.feeKg),
  );
  return render(doc, format);
}

const draftBody = quotePayloadSchema.extend({ format: z.enum(["pdf", "xlsx"]) });

/** Draft offer from the calculator (nothing saved): POST /api/export/quote {header, lines, format}. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return json("unauthorized", 401);
  if (!canEditQuotes(user.role)) return json("forbidden", 403);
  const parsed = draftBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json("invalid", 400);
  const { header, lines, format } = parsed.data;
  const included: OfferLineInput[] = lines.filter((l) => l.include);
  if (included.length === 0) return json("invalid", 400);
  const { supabase, products, formats, feePerTonne } = await offerData();
  if (included.some((l) => !products.has(l.product))) return json("invalid", 400);
  const company = await supabase
    .from("companies")
    .select("name, country")
    .eq("id", header.companyId)
    .maybeSingle();
  if (!company.data) return json("invalid", 400);
  const doc = buildOffer(
    {
      number: null,
      language: header.language,
      customer: company.data.name,
      country: company.data.country,
      incoterm: header.incoterm,
      place: header.place,
      expectedDate: header.expectedDate,
      notes: header.notes,
    },
    included,
    products,
    formats,
    feePerTonne,
  );
  return render(doc, format);
}
