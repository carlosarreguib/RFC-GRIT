import { pageTitle } from "@/lib/page-title";
import { getTranslations } from "next-intl/server";
import { NewPasswordForm } from "@/components/auth/new-password-form";
import { FormMessage } from "@/components/auth/form-error";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";

export const generateMetadata = () => pageTitle("account.title");

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await requireUser({ allowQuoteOnly: true });
  const sp = await searchParams;
  const t = await getTranslations();

  return (
    <section className="flex max-w-xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t("account.title")}</h1>
      {sp.force && <FormMessage kind="error">{t("account.forceChange")}</FormMessage>}

      <Card>
        <CardHeader>
          <CardTitle>{t("account.profile")}</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-[8rem_1fr] items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("auth.email")}</span>
          <span>{user.email}</span>
          <span className="text-muted-foreground">{t("account.fullName")}</span>
          <span>{user.fullName ?? t("common.none")}</span>
          <span className="text-muted-foreground">{t("account.role")}</span>
          <span>{t(`users.roles.${user.role}`)}</span>
          <span className="text-muted-foreground">{t("account.language")}</span>
          <span>
            <LanguageSwitcher />
          </span>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("account.changePassword")}</CardTitle>
        </CardHeader>
        <CardContent>
          <NewPasswordForm />
        </CardContent>
      </Card>
    </section>
  );
}
