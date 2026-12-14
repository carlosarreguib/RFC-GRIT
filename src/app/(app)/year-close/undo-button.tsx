"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { FormMessage } from "@/components/auth/form-error";
import { ConfirmDialog } from "@/components/grid/confirm-dialog";
import { Button } from "@/components/ui/button";
import { undoYearClose } from "./actions";

export function UndoButton({ id, year }: { id: string; year: number }) {
  const t = useTranslations("yearClose");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function undo() {
    setOpen(false);
    setError(null);
    startTransition(async () => {
      const result = await undoYearClose(id);
      if (result.ok) {
        void queryClient.invalidateQueries({ queryKey: ["alerts"] });
        router.refresh();
      } else setError(t(`errors.${result.error}`));
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          variant="destructive"
          data-testid="undo-close"
          disabled={pending}
          onClick={() => setOpen(true)}
        >
          {t("undo.button", { year })}
        </Button>
      </div>
      {error && <FormMessage kind="error">{error}</FormMessage>}
      <ConfirmDialog
        open={open}
        title={t("undo.title", { year })}
        body={t("undo.body")}
        confirmLabel={t("undo.confirm")}
        cancelLabel={t("dialog.cancel")}
        onConfirm={undo}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}
