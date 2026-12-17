import { pageTitle } from "@/lib/page-title";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { igfKg } from "@/engine";
import { getEngineResult } from "@/lib/data/engine-cache";
import { canEditMasterData } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { ProductsTable, type ProductRow } from "./products-table";

export const generateMetadata = () => pageTitle("nav.products");

export default async function ProductsPage() {
  const user = await requireUser();
  const t = await getTranslations();
  const supabase = await createClient();
  const [{ data: products }, r, settings] = await Promise.all([
    supabase.from("products").select("*").order("name"),
    getEngineResult(),
    supabase.from("settings").select("igf_eur_per_t").eq("id", 1).single(),
  ]);
  const igfPerTonne = settings.data?.igf_eur_per_t ?? 15;

  const rows: ProductRow[] = (products ?? []).map((p) => {
    const calc = r.productCalcs.get(p.name);
    return {
      id: p.id,
      name: p.name,
      tradeName: p.trade_name,
      safetyClass: p.safety_class,
      category: p.category,
      isStock: p.is_stock,
      splitEuCn: p.split_eu_cn,
      defaultEuPct: p.default_eu_pct,
      gwp: p.gwp_ar4,
      stdCost: p.std_cost_eur_kg,
      stockOrder: p.stock_order,
      aerosolGradeId: p.aerosol_grade_product_id,
      costRef: calc?.costRef ?? null,
      nonStockCost: calc?.nonStockCost ?? null,
      recipeTotal: calc?.recipeTotal ?? 1,
      igf: igfKg({ gwp: p.gwp_ar4 }, { igfPerTonne }),
    };
  });

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("nav.products")}</h1>
        <p className="text-muted-foreground text-sm">{t("products.subtitle")}</p>
      </div>
      <ProductsTable rows={rows} canEdit={canEditMasterData(user.role)} />
    </section>
  );
}
