import { getTranslations } from "next-intl/server";
import { GritLogo } from "@/components/brand/grit-logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("app");
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-8 bg-[radial-gradient(ellipse_at_top,var(--brand-tint),transparent_60%)] p-4">
      <div
        aria-hidden
        className="from-brand-green via-brand-green-light to-brand-lime fixed inset-x-0 top-0 h-1 bg-gradient-to-r"
      />
      <div className="absolute top-4 right-4">
        <LanguageSwitcher />
      </div>
      <header className="flex flex-col items-center gap-3 text-center">
        <GritLogo className="w-56 sm:w-64" />
        <p translate="no" className="text-muted-foreground text-sm font-medium tracking-wide">
          {t("name")}
        </p>
      </header>
      <div className="w-full max-w-sm">{children}</div>
      <p className="text-muted-foreground max-w-sm text-center text-xs text-balance">
        {t("description")}
      </p>
    </div>
  );
}
