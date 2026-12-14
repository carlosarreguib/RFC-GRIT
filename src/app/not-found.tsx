import Link from "next/link";
import { getTranslations } from "next-intl/server";

export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-8">
      <h1 className="text-2xl font-semibold">{t("notFoundTitle")}</h1>
      <p className="text-muted-foreground text-sm">{t("notFoundBody")}</p>
      <div>
        <Link
          href="/dashboard"
          className="bg-primary text-primary-foreground inline-flex h-9 items-center rounded-md px-3 text-sm"
        >
          {t("home")}
        </Link>
      </div>
    </main>
  );
}
