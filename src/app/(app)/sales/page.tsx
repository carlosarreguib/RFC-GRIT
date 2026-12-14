import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { salesPayload } from "@/lib/data/grid-payload";
import { SalesGrid } from "./sales-grid";

export default async function SalesPage() {
  const user = await requireUser();
  const t = await getTranslations("nav");
  const initial = await salesPayload("current", user.role);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("sales")}</h1>
      <SalesGrid initial={initial} role={user.role} defaultRep={user.repCode} />
    </section>
  );
}
