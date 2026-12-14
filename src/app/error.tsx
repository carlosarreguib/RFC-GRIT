"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Last-resort boundary for any screen: translated, with a retry and the error digest to quote. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("common");
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-8" role="alert">
      <h1 className="text-2xl font-semibold">{t("errorTitle")}</h1>
      <p className="text-muted-foreground text-sm">{t("errorBody")}</p>
      {error.digest && (
        <p className="text-muted-foreground text-xs">{t("errorRef", { digest: error.digest })}</p>
      )}
      <div>
        <Button onClick={reset}>{t("retry")}</Button>
      </div>
    </main>
  );
}
