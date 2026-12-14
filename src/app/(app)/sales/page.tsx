import { pageTitle } from "@/lib/page-title";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { salesPayload } from "@/lib/data/grid-payload";
import { SalesGrid } from "./sales-grid";

export const generateMetadata = () => pageTitle("nav.sales");

export default async function SalesPage({ searchParams }: PageProps<"/sales">) {
  const user = await requireUser();
  const issues = (await searchParams).issues === "1";
  const t = await getTranslations("nav");
  const initial = await salesPayload(issues ? "all" : "current", user.role);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("sales")}</h1>
      <SalesGrid
        initial={initial}
        role={user.role}
        defaultRep={user.repCode}
        onlyInvalid={issues}
      />
    </section>
  );
}
