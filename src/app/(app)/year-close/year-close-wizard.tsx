"use client";

import { useId, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, CheckCircle2 } from "lucide-react";
import { ConfirmDialog } from "@/components/grid/confirm-dialog";
import {
  formatNumber,
  formatNumberRaw,
  parseNumber,
  type GridLocale,
} from "@/components/grid/parsers";
import { FormMessage } from "@/components/auth/form-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CloseProposal, ReviewIssues } from "@/engine";
import { confirmYearClose } from "./actions";

type Step = 1 | 2 | 3 | 4;
const STEPS: Step[] = [1, 2, 3, 4];

interface Field {
  kg: string;
  cost: string;
}

/** typed text → number | null (empty) | undefined (not a number) */
const num = (text: string, locale: GridLocale) => parseNumber(text, locale);

export function YearCloseWizard(props: {
  proposal: CloseProposal;
  review: ReviewIssues;
  quotaNewYear: number | null;
}) {
  const { proposal, review } = props;
  const t = useTranslations("yearClose");
  const locale = useLocale() as GridLocale;
  const router = useRouter();
  const queryClient = useQueryClient();
  const quotaId = useId();
  const [step, setStep] = useState<Step>(1);
  const [fields, setFields] = useState<Record<string, Field>>(() =>
    Object.fromEntries(
      proposal.items.map((i) => [
        i.position,
        { kg: formatNumberRaw(i.kg, locale), cost: formatNumberRaw(i.cost, locale) },
      ]),
    ),
  );
  const [quota, setQuota] = useState(formatNumberRaw(props.quotaNewYear, locale));
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  const rows = useMemo(
    () =>
      proposal.items.map((item) => {
        const f = fields[item.position]!;
        const kg = num(f.kg, locale);
        const cost = num(f.cost, locale);
        const kgOk = kg !== undefined && kg !== null && kg >= 0;
        const costOk = cost !== undefined && (cost === null || cost >= 0);
        const costNeeded = kgOk && kg > 0 && cost === null;
        const valid = kgOk && costOk && !costNeeded;
        const value = valid ? kg * (cost ?? 0) : 0;
        const proposedValue = item.kg * (item.cost ?? 0);
        return {
          item,
          kg: kgOk ? kg : 0,
          cost: cost ?? null,
          valid,
          costNeeded,
          value,
          proposedValue,
        };
      }),
    [proposal.items, fields, locale],
  );
  const allValid = rows.every((r) => r.valid);
  const quotaParsed = num(quota, locale);
  const quotaOk = quotaParsed !== undefined && (quotaParsed === null || quotaParsed >= 0);
  const totals = useMemo(
    () => ({
      kg: rows.reduce((a, r) => a + r.kg, 0),
      value: rows.reduce((a, r) => a + r.value, 0),
      proposedKg: rows.reduce((a, r) => a + r.item.kg, 0),
      proposedValue: rows.reduce((a, r) => a + r.proposedValue, 0),
      changed: rows.filter((r) => r.kg !== r.item.kg || r.cost !== r.item.cost).length,
    }),
    [rows],
  );

  const fmt = (n: number, d = 0) => formatNumber(n, locale, d);
  const signed = (n: number, d = 0) => (n > 0 ? "+" : "") + fmt(n, d);
  const setField = (position: string, patch: Partial<Field>) =>
    setFields((prev) => ({ ...prev, [position]: { ...prev[position]!, ...patch } }));

  function confirm() {
    setConfirming(false);
    setError(null);
    startTransition(async () => {
      const result = await confirmYearClose({
        newOpeningDate: proposal.newOpeningDate,
        lines: rows.map((r) => ({ position: r.item.position, kg: r.kg, cost: r.cost })),
        quota: quotaParsed ?? null,
      });
      if (result.ok) {
        setDone(true);
        void queryClient.invalidateQueries({ queryKey: ["alerts"] });
        router.refresh();
      } else setError(t(`errors.${result.error}`));
    });
  }

  if (done)
    return (
      <div className="flex flex-col gap-3" data-testid="close-done">
        <FormMessage kind="success">
          {t("done", { year: proposal.newYear, date: proposal.newOpeningDate })}
        </FormMessage>
        <div>
          <Link
            href="/rfc"
            className="bg-primary text-primary-foreground inline-flex h-9 items-center rounded-md px-3 text-sm"
          >
            {t("goToRfc")}
          </Link>
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-2" aria-label={t("steps")}>
        {STEPS.map((s) => {
          const state = s === step ? "current" : s < step ? "done" : "todo";
          return (
            <li key={s} className="flex items-center gap-2">
              {s > 1 && (
                <span
                  aria-hidden
                  className={`hidden h-px w-6 sm:block ${s <= step ? "bg-brand-text" : "bg-border"}`}
                />
              )}
              <span
                aria-current={state === "current" ? "step" : undefined}
                className={`flex items-center gap-2 text-sm ${state === "todo" ? "text-muted-foreground" : "font-medium"}`}
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums ${
                    state === "current"
                      ? "bg-primary text-primary-foreground border-transparent"
                      : state === "done"
                        ? "border-brand-text text-brand-text"
                        : "bg-background"
                  }`}
                >
                  {state === "done" ? <Check className="size-3.5" aria-hidden /> : s}
                </span>
                {t(`step${s}.title`)}
              </span>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <section className="flex flex-col gap-3" data-testid="step-review">
          <p className="text-muted-foreground text-sm">
            {t("step1.intro", { year: proposal.year, newYear: proposal.newYear })}
          </p>
          <ul className="flex flex-col gap-2 text-sm">
            <ReviewItem
              ok={review.stalePurchases + review.staleSales === 0}
              testId="review-stale"
              text={t("step1.stale", {
                purchases: review.stalePurchases,
                sales: review.staleSales,
              })}
              okText={t("step1.staleOk")}
            />
            <ReviewItem
              ok={review.pendingOpenings.length === 0}
              testId="review-pending"
              text={t("step1.pending", {
                count: review.pendingOpenings.length,
                list: review.pendingOpenings.join(", "),
              })}
              okText={t("step1.pendingOk")}
            />
            <ReviewItem
              ok={!review.quotaMissing}
              testId="review-quota"
              text={t("step1.quotaMissing", { year: proposal.newYear })}
              okText={t("step1.quotaOk", { year: proposal.newYear })}
            />
            {review.openingsAlreadyExist > 0 && (
              <li className="text-destructive" role="alert" data-testid="review-exists">
                {t("step1.exists", {
                  count: review.openingsAlreadyExist,
                  date: proposal.newOpeningDate,
                })}
              </li>
            )}
          </ul>
        </section>
      )}

      {step >= 2 && step <= 3 && (
        <section className="flex flex-col gap-3" data-testid={`step-${step}`}>
          <p className="text-muted-foreground text-sm">
            {step === 2
              ? t("step2.intro", { month: proposal.lastMonth.slice(0, 7) })
              : t("step3.intro")}
          </p>
          <div tabIndex={0} className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <caption className="sr-only">{t(`step${step as 2 | 3}.title`)}</caption>
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    {t("col.position")}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    {step === 2 ? t("col.closingKg") : t("col.proposedKg")}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    {t("col.wac")}
                  </th>
                  {step === 3 && (
                    <>
                      <th scope="col" className="px-3 py-2 text-right">
                        {t("col.realKg")}
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        {t("col.realCost")}
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        {t("col.diffKg")}
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        {t("col.diffValue")}
                      </th>
                    </>
                  )}
                  <th scope="col" className="px-3 py-2">
                    {t("col.notes")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.item.position}
                    className="border-t"
                    data-testid={`row-${r.item.position}`}
                  >
                    <th scope="row" className="px-3 py-1.5 text-left font-medium">
                      {r.item.position}
                    </th>
                    <td className="px-3 py-1.5 text-right tabular-nums">{fmt(r.item.kg, 1)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {r.item.cost === null ? "–" : fmt(r.item.cost, 4)}
                    </td>
                    {step === 3 && (
                      <>
                        <td className="px-3 py-1">
                          <Input
                            aria-label={`${t("col.realKg")} ${r.item.position}`}
                            data-testid={`kg-${r.item.position}`}
                            inputMode="decimal"
                            className="h-8 w-32 text-right tabular-nums"
                            aria-invalid={fields[r.item.position]!.kg !== "" && !r.valid}
                            value={fields[r.item.position]!.kg}
                            onChange={(e) => setField(r.item.position, { kg: e.target.value })}
                          />
                        </td>
                        <td className="px-3 py-1">
                          <Input
                            aria-label={`${t("col.realCost")} ${r.item.position}`}
                            data-testid={`cost-${r.item.position}`}
                            inputMode="decimal"
                            className="h-8 w-28 text-right tabular-nums"
                            aria-invalid={!r.valid}
                            value={fields[r.item.position]!.cost}
                            onChange={(e) => setField(r.item.position, { cost: e.target.value })}
                          />
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {signed(r.kg - r.item.kg, 1)}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {signed(r.value - r.proposedValue, 0)}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-1.5">
                      <span className="flex flex-wrap gap-1">
                        {r.item.negative && (
                          <Badge variant="destructive">{t("flag.negative")}</Badge>
                        )}
                        {r.item.pending && <Badge variant="outline">{t("flag.pending")}</Badge>}
                        {step === 3 && r.costNeeded && (
                          <Badge variant="destructive">{t("flag.costNeeded")}</Badge>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted/30 border-t font-medium">
                <tr>
                  <th scope="row" className="px-3 py-2 text-left">
                    {t("col.total")}
                  </th>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(totals.proposedKg, 1)}</td>
                  <td />
                  {step === 3 && (
                    <>
                      <td className="px-3 py-2 text-right tabular-nums" data-testid="total-kg">
                        {fmt(totals.kg, 1)}
                      </td>
                      <td />
                      <td className="px-3 py-2 text-right tabular-nums">
                        {signed(totals.kg - totals.proposedKg, 1)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {signed(totals.value - totals.proposedValue, 0)}
                      </td>
                    </>
                  )}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          {step === 3 && !allValid && <FormMessage kind="error">{t("step3.invalid")}</FormMessage>}
        </section>
      )}

      {step === 4 && (
        <section className="flex max-w-xl flex-col gap-4" data-testid="step-confirm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-muted-foreground">{t("step4.positions")}</dt>
            <dd>{rows.length}</dd>
            <dt className="text-muted-foreground">{t("step4.changed")}</dt>
            <dd data-testid="summary-changed">{totals.changed}</dd>
            <dt className="text-muted-foreground">{t("step4.totalKg")}</dt>
            <dd className="tabular-nums">{fmt(totals.kg, 1)}</dd>
            <dt className="text-muted-foreground">{t("step4.totalValue")}</dt>
            <dd className="tabular-nums">{fmt(totals.value / 1000, 1)} k€</dd>
            <dt className="text-muted-foreground">{t("step4.newOpening")}</dt>
            <dd>{proposal.newOpeningDate}</dd>
          </dl>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={quotaId}>{t("step4.quota", { year: proposal.newYear })}</Label>
            <Input
              id={quotaId}
              data-testid="quota-input"
              inputMode="decimal"
              className="w-56 text-right tabular-nums"
              aria-invalid={!quotaOk}
              value={quota}
              onChange={(e) => setQuota(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">{t("step4.quotaHint")}</p>
          </div>
          {error && <FormMessage kind="error">{error}</FormMessage>}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {step > 1 && (
          <Button
            variant="outline"
            onClick={() => setStep((s) => (s - 1) as Step)}
            disabled={pending}
          >
            {t("back")}
          </Button>
        )}
        {step < 4 && (
          <Button
            data-testid="next"
            onClick={() => setStep((s) => (s + 1) as Step)}
            disabled={(step === 3 && !allValid) || review.openingsAlreadyExist > 0}
          >
            {t("next")}
          </Button>
        )}
        {step === 4 && (
          <Button
            data-testid="close-year"
            onClick={() => setConfirming(true)}
            disabled={pending || !allValid || !quotaOk}
          >
            {pending ? t("closing") : t("confirm", { year: proposal.year })}
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title={t("dialog.title", { year: proposal.year })}
        body={t("dialog.body", { newYear: proposal.newYear, date: proposal.newOpeningDate })}
        confirmLabel={t("dialog.confirm")}
        cancelLabel={t("dialog.cancel")}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}

function ReviewItem(props: { ok: boolean; text: string; okText: string; testId: string }) {
  return (
    <li
      data-testid={props.testId}
      data-ok={props.ok}
      className={`flex items-start gap-2 rounded-md border px-3 py-2 ${
        props.ok
          ? "text-muted-foreground"
          : "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-300"
      }`}
    >
      {props.ok ? (
        <CheckCircle2 className="text-brand-text mt-0.5 size-4 shrink-0" aria-hidden />
      ) : (
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400"
          aria-hidden
        />
      )}
      <span>{props.ok ? props.okText : props.text}</span>
    </li>
  );
}
