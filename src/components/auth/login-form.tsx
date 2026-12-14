"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { signIn, type AuthErrorCode, type FormState } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormMessage } from "./form-error";

export function LoginForm({ next, initialError }: { next?: string; initialError?: AuthErrorCode }) {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, {
    error: initialError,
  });

  return (
    <form action={action} className="flex flex-col gap-4">
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && <FormMessage kind="error">{t(`errors.${state.error}`)}</FormMessage>}
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t("email")}</Label>
        <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{t("password")}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? t("signingIn") : t("signIn")}
      </Button>
      <Link
        href="/forgot-password"
        className="text-muted-foreground text-center text-sm hover:underline"
      >
        {t("forgot")}
      </Link>
    </form>
  );
}
