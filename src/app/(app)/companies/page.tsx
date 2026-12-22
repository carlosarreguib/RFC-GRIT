import { pageTitle } from "@/lib/page-title";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { canEditCompanies } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { CompaniesTable, type CompanyRow } from "./companies-table";

export const generateMetadata = () => pageTitle("nav.companies");

export default async function CompaniesPage() {
  const user = await requireUser();
  const t = await getTranslations();
  const supabase = await createClient();
  const [companies, markets] = await Promise.all([
    supabase
      .from("companies")
      .select("id, name, role, market, default_channel, country")
      .order("name"),
    supabase.from("markets").select("name, channel").order("name"),
  ]);
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("nav.companies")}</h1>
        <p className="text-muted-foreground text-sm">{t("companies.subtitle")}</p>
      </div>
      <CompaniesTable
        rows={(companies.data ?? []) as CompanyRow[]}
        markets={markets.data ?? []}
        canEdit={canEditCompanies(user.role)}
      />
    </section>
  );
}
