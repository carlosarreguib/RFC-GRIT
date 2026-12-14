"use client";

import { useActionState, useId, useState, useTransition } from "react";
import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { FormMessage } from "@/components/auth/form-error";
import { ROLES, type Role } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { createUser, resetUserPassword, updateUser, type UserActionState } from "./actions";

export interface RepOption {
  id: string;
  code: string;
}

export interface UserRowData {
  id: string;
  email: string;
  fullName: string | null;
  role: Role;
  repId: string | null;
  active: boolean;
  isMe: boolean;
}

const selectClass =
  "border-input bg-background h-8 w-full min-w-24 rounded-md border px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

function Result({ state }: { state: UserActionState }) {
  const t = useTranslations("users");
  if (state.error) return <FormMessage kind="error">{t(`errors.${state.error}`)}</FormMessage>;
  if (state.success) {
    const key =
      state.success === "created"
        ? "created"
        : state.success === "updated"
          ? "updated"
          : "passwordReset";
    return <FormMessage kind="success">{t(key)}</FormMessage>;
  }
  return null;
}

export function CreateUserForm({ reps }: { reps: RepOption[] }) {
  const t = useTranslations("users");
  const [state, action, pending] = useActionState<UserActionState, FormData>(createUser, {});

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Result state={state} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="new-email">{t("email")}</Label>
        <Input id="new-email" name="email" type="email" required autoComplete="off" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="new-name">{t("fullName")}</Label>
        <Input id="new-name" name="fullName" autoComplete="off" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="new-password">{t("tempPassword")}</Label>
        <Input
          id="new-password"
          name="password"
          type="text"
          minLength={8}
          required
          autoComplete="off"
        />
        <p className="text-muted-foreground text-xs">{t("tempPasswordHint")}</p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="new-role">{t("role")}</Label>
          <select id="new-role" name="role" className={selectClass} defaultValue="consulta">
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`roles.${r}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="new-rep">{t("rep")}</Label>
          <select id="new-rep" name="repId" className={selectClass} defaultValue="">
            <option value="">—</option>
            {reps.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? t("creating") : t("createButton")}
        </Button>
      </div>
    </form>
  );
}

export function UserRow({ user, reps }: { user: UserRowData; reps: RepOption[] }) {
  const t = useTranslations("users");
  const tc = useTranslations("common");
  const [role, setRole] = useState<Role>(user.role);
  const [repId, setRepId] = useState(user.repId ?? "");
  const [fullName, setFullName] = useState(user.fullName ?? "");
  const [tempPassword, setTempPassword] = useState("");
  const [showReset, setShowReset] = useState(false);
  const [state, setState] = useState<UserActionState>({});
  const [pending, startTransition] = useTransition();
  const resetId = useId();

  const dirty =
    role !== user.role || repId !== (user.repId ?? "") || fullName !== (user.fullName ?? "");
  const run = (fn: () => Promise<UserActionState>) =>
    startTransition(async () => setState(await fn()));
  const discard = () => {
    setRole(user.role);
    setRepId(user.repId ?? "");
    setFullName(user.fullName ?? "");
  };

  return (
    <tr
      className={`border-t transition-colors duration-150 ${dirty ? "bg-accent/60" : ""} ${user.active ? "" : "text-muted-foreground"}`}
      data-testid={`user-row-${user.email}`}
    >
      <td className="px-2 py-2 align-middle">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium [overflow-wrap:anywhere]">{user.email}</span>
          {user.isMe && <Badge variant="outline">{tc("you")}</Badge>}
        </div>
      </td>
      <td className="px-2 py-2 align-middle">
        <Input
          className="h-8 min-w-40"
          aria-label={t("fullName")}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
      </td>
      <td className="px-2 py-2 align-middle">
        <select
          aria-label={t("role")}
          className={cn(selectClass, "min-w-36")}
          value={role}
          disabled={user.isMe}
          title={user.isMe ? t("errors.self") : undefined}
          onChange={(e) => setRole(e.target.value as Role)}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </select>
      </td>
      <td className="px-2 py-2 align-middle">
        <select
          aria-label={t("rep")}
          className={selectClass}
          value={repId}
          onChange={(e) => setRepId(e.target.value)}
        >
          <option value="">—</option>
          {reps.map((r) => (
            <option key={r.id} value={r.id}>
              {r.code}
            </option>
          ))}
        </select>
      </td>
      <td className="px-2 py-2 align-middle">
        <Badge variant={user.active ? "default" : "secondary"}>
          {user.active ? t("active") : t("inactive")}
        </Badge>
      </td>
      <td className="px-2 py-2 align-middle">
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
            {dirty && (
              <>
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(() => updateUser({}, { id: user.id, fullName, role, repId: repId || null }))
                  }
                >
                  {t("save")}
                </Button>
                <Button size="sm" variant="ghost" disabled={pending} onClick={discard}>
                  {tc("cancel")}
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={showReset}
              aria-controls={resetId}
              onClick={() => setShowReset((v) => !v)}
            >
              <KeyRound aria-hidden />
              {t("resetToggle")}
            </Button>
            {!user.isMe && (
              <Button
                size="sm"
                variant="outline"
                className={user.active ? "hover:text-destructive" : undefined}
                disabled={pending}
                onClick={() => run(() => updateUser({}, { id: user.id, active: !user.active }))}
              >
                {user.active ? t("deactivate") : t("activate")}
              </Button>
            )}
          </div>
          {showReset && (
            <div id={resetId} className="flex w-full max-w-sm gap-2">
              <Input
                className="h-8"
                aria-label={t("resetPassword")}
                placeholder={t("tempPassword")}
                value={tempPassword}
                minLength={8}
                autoComplete="off"
                onChange={(e) => setTempPassword(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={pending || tempPassword.length < 8}
                onClick={() =>
                  run(async () => {
                    const r = await resetUserPassword({}, { id: user.id, password: tempPassword });
                    if (r.success) {
                      setTempPassword("");
                      setShowReset(false);
                    }
                    return r;
                  })
                }
              >
                {t("setPassword")}
              </Button>
            </div>
          )}
          <Result state={state} />
        </div>
      </td>
    </tr>
  );
}
