import { pageTitle } from "@/lib/page-title";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { canEditMasterData } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { RecipeEditor, type ComponentOption } from "./recipe-editor";

export const generateMetadata = () => pageTitle("nav.products");

export default async function ProductPage({ params }: PageProps<"/products/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: product }, { data: recipe }, { data: all }, r] = await Promise.all([
    supabase.from("products").select("id, name, trade_name, category").eq("id", id).maybeSingle(),
    supabase.from("recipe_components").select("component_product_id, share").eq("product_id", id),
    supabase.from("products").select("id, name, is_stock").order("name"),
    getEngineResult(),
  ]);
  if (!product) notFound();

  const calc = r.productCalcs.get(product.name);
  const options: ComponentOption[] = (all ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    isStock: p.is_stock,
    costRef: r.productCalcs.get(p.name)?.costRef ?? null,
  }));

  return (
    <section className="flex flex-col gap-4">
      <div>
        <Link href="/products" className="text-muted-foreground text-sm hover:underline">
          ← {t("nav.products")}
        </Link>
        <h1 className="text-2xl font-semibold">{product.name}</h1>
        <p className="text-muted-foreground text-sm">
          {product.trade_name ? `${product.trade_name} · ` : ""}
          {product.category}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("products.recipeEditor.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground mb-3 text-sm">{t("products.recipeEditor.hint")}</p>
          <RecipeEditor
            productId={product.id}
            productName={product.name}
            productCostRef={calc?.costRef ?? null}
            initial={(recipe ?? []).map((c) => ({
              componentId: c.component_product_id,
              share: c.share,
            }))}
            options={options}
            nonStockCost={calc?.nonStockCost ?? null}
            canEdit={canEditMasterData(user.role)}
          />
        </CardContent>
      </Card>
    </section>
  );
}
