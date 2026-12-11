import { getTranslations } from "next-intl/server";
import type { NavItem } from "./nav-items";

export async function PlaceholderPage({ labelKey, phase }: Pick<NavItem, "labelKey" | "phase">) {
  const t = await getTranslations();
  return (
    <section>
      <h1 className="text-2xl font-semibold">{t(`nav.${labelKey}`)}</h1>
      <p className="mt-2 font-medium">{t("placeholder.title")}</p>
      <p className="text-muted-foreground">{t("placeholder.body", { phase })}</p>
    </section>
  );
}
