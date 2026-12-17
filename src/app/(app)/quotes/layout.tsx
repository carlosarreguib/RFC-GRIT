import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { QuoteTabs } from "./quote-tabs";

export default async function QuotesLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  const t = await getTranslations("quotes");
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>
      <QuoteTabs />
      {children}
    </section>
  );
}
