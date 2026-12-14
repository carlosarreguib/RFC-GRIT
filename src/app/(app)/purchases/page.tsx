import { pageTitle } from "@/lib/page-title";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { purchasesPayload } from "@/lib/data/grid-payload";
import { PurchasesGrid } from "./purchases-grid";

export const generateMetadata = () => pageTitle("nav.purchases");

export default async function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  const user = await requireUser();
  const issues = (await searchParams).issues === "1";
  const t = await getTranslations("nav");
  const initial = await purchasesPayload(issues ? "all" : "current", user.role);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("purchases")}</h1>
      <PurchasesGrid
        initial={initial}
        role={user.role}
        defaultRep={user.repCode}
        onlyInvalid={issues}
      />
    </section>
  );
}
