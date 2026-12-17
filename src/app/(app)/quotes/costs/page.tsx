import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { costSuggestions, loadQuoteCosts } from "@/lib/data/quotes";
import { pageTitle } from "@/lib/page-title";
import { canEditQuoteCosts } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { CostsTable, type CostRow } from "./costs-table";

export const generateMetadata = () => pageTitle("quotes.tabs.costs");

export default async function QuoteCostsPage() {
  const user = await requireUser();
  const t = await getTranslations("quotes");
  const supabase = await createClient();
  const [r, products] = await Promise.all([
    getEngineResult(),
    supabase.from("products").select("id, name").order("name"),
  ]);
  const productName = new Map((products.data ?? []).map((p) => [p.id, p.name]));
  const costs = await loadQuoteCosts(supabase, productName);
  const hints = costSuggestions(r);
  const rows: CostRow[] = (products.data ?? []).map((p) => ({
    id: p.id,
    product: p.name,
    costEu: costs[p.name]?.costEu ?? null,
    costCn: costs[p.name]?.costCn ?? null,
    defaultCnPct: costs[p.name]?.defaultCnPct ?? null,
    ...(hints[p.name] ?? { lastEu: null, lastCn: null, wacEu: null, wacCn: null }),
  }));
  const canEdit = canEditQuoteCosts(user.role);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("tabs.costs")}</CardTitle>
        <CardDescription>{t("costs.hint")}</CardDescription>
        {!canEdit && <CardDescription>{t("costs.readOnly")}</CardDescription>}
      </CardHeader>
      <CardContent>
        <CostsTable rows={rows} canEdit={canEdit} />
      </CardContent>
    </Card>
  );
}
