import { getTranslations } from "next-intl/server";

/** Shown while a screen loads the data and runs the engine (instant navigation feedback). */
export default async function Loading() {
  const t = await getTranslations("common");
  return (
    <div role="status" aria-live="polite" className="text-muted-foreground p-4 text-sm">
      {t("loading")}
    </div>
  );
}
