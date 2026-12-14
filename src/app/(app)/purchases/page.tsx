import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { purchasesPayload } from "@/lib/data/grid-payload";
import { PurchasesGrid } from "./purchases-grid";

export default async function PurchasesPage() {
  const user = await requireUser();
  const t = await getTranslations("nav");
  const initial = await purchasesPayload("current", user.role);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("purchases")}</h1>
      <PurchasesGrid initial={initial} role={user.role} defaultRep={user.repCode} />
    </section>
  );
}
