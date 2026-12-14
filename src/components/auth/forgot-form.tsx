"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { requestPasswordReset, type FormState } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormMessage } from "./form-error";

export function ForgotForm() {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState<FormState, FormData>(requestPasswordReset, {});

  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error && <FormMessage kind="error">{t(`errors.${state.error}`)}</FormMessage>}
      {state.success && <FormMessage kind="success">{t("resetSent")}</FormMessage>}
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t("email")}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? t("sending") : t("sendReset")}
      </Button>
      <Link href="/login" className="text-muted-foreground text-center text-sm hover:underline">
        {t("backToLogin")}
      </Link>
    </form>
  );
}
