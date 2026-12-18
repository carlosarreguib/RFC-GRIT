"use client";

import { Fragment, useId, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FileSpreadsheet, FileText, Plus, Trash2 } from "lucide-react";
import { FormMessage } from "@/components/auth/form-error";
import { ConfirmDialog } from "@/components/grid/confirm-dialog";
import {
  formatDate,
  formatNumber,
  formatNumberRaw,
  parseNumber,
  type GridLocale,
} from "@/components/grid/parsers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  defaultFreight,
  packageDeposits,
  packagesKg,
  quoteLine,
  quoteTotals,
  validationEnv,
  type QuoteCost,
  type QuoteLineInput,
  type QuoteLineResult,
} from "@/engine";
import { saveResponseAsFile } from "@/lib/download";
import type { QuoteContext } from "@/lib/data/quotes";
import { cn } from "@/lib/utils";
import { confirmQuote, type ConfirmQuoteError } from "./actions";
import type { QuoteLinePayload, QuotePayload } from "./schema";

interface LineState {
  key: number;
  include: boolean;
  product: string;
  formatCode: string;
  /** number of packages and kg per package as typed (kg = packages × kg per package) */
  packages: string;
  kgPerPackage: string;
  /** gas price per kg as typed (EU quota fee and IGF excluded) */
  gasPrice: string;
  /** the line charges the EU quota fee / the IGF to the customer */
  chargeFee: boolean;
  chargeIgf: boolean;
  royalty: string;
  containers: string;
  costPerContainer: string;
  /** component → % CN as typed (percent, e.g. "10") */
  cn: Record<string, string>;
  /** aerosol-grade % as typed */
  aerosol: string;
  open: boolean;
}

interface Header {
  companyId: string;
  language: "es" | "en";
  incoterm: string;
  place: string;
  expectedDate: string;
  notes: string;
}

/** Default delivery terms of each offer language (the Excel's ESP / ENG sheets). */
const TERMS = {
  es: { incoterm: "EXW", place: "Avinyó" },
  en: { incoterm: "DAP", place: "" },
} as const;

// inputs sit at the right of their cell, under their right-aligned header
const inputCls = "ml-auto block h-8 text-right tabular-nums";
const calcCls = "bg-muted/40 px-2 text-right tabular-nums whitespace-nowrap";

let nextKey = 1;

function emptyLine(): LineState {
  return {
    key: nextKey++,
    include: true,
    product: "",
    formatCode: "",
    packages: "",
    kgPerPackage: "",
    gasPrice: "",
    chargeFee: false,
    chargeIgf: false,
    royalty: "",
    containers: "",
    costPerContainer: "",
    cn: {},
    aerosol: "",
    open: false,
  };
}

/** first day of the month after `month` (YYYY-MM-01) */
function nextMonth(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

export function QuoteCalculator(props: {
  ctx: QuoteContext;
  canEdit: boolean;
  prefill: QuotePayload | null;
}) {
  const { ctx, canEdit, prefill } = props;
  // quote-only role: customer-facing columns only (no costs, margins, CN split or quota)
  const limited = ctx.limited;
  const t = useTranslations("quotes");
  const locale = useLocale() as GridLocale;
  const router = useRouter();
  const queryClient = useQueryClient();
  const formId = useId();

  const [header, setHeader] = useState<Header>(() => {
    if (prefill) {
      const h = prefill.header;
      return {
        companyId: h.companyId,
        language: h.language,
        incoterm: h.incoterm ?? "",
        place: h.place ?? "",
        expectedDate: h.expectedDate,
        notes: h.notes ?? "",
      };
    }
    const language = locale === "en" ? "en" : "es";
    return {
      companyId: "",
      language,
      incoterm: ctx.incoterms.includes(TERMS[language].incoterm) ? TERMS[language].incoterm : "",
      place: TERMS[language].place,
      expectedDate: nextMonth(ctx.currentMonth),
      notes: "",
    };
  });
  const [lines, setLines] = useState<LineState[]>(() =>
    prefill
      ? prefill.lines.map((l) => ({
          ...emptyLine(),
          product: l.product,
          formatCode: l.formatCode ?? "",
          packages: formatNumberRaw(l.packages, locale),
          kgPerPackage: formatNumberRaw(l.kgPerPackage, locale),
          gasPrice: formatNumberRaw(l.gasPrice, locale),
          chargeFee: l.chargeFee,
          chargeIgf: l.chargeIgf,
          royalty: l.royalty ? formatNumberRaw(l.royalty, locale) : "",
          containers: l.containers ? formatNumberRaw(l.containers, locale) : "",
          costPerContainer: l.costPerContainer ? formatNumberRaw(l.costPerContainer, locale) : "",
          cn: Object.fromEntries(
            Object.entries(l.cnPct).map(([c, v]) => [c, formatNumberRaw(v * 100, locale)]),
          ),
          aerosol: l.aerosolPct === null ? "" : formatNumberRaw(l.aerosolPct * 100, locale),
        }))
      : [emptyLine()],
  );
  /** freight as typed; null = the default (freight under the free-freight kg, else included) */
  const [freightText, setFreightText] = useState<string | null>(() =>
    prefill ? formatNumberRaw(prefill.header.freightEur, locale) : null,
  );
  /** general terms as edited for this offer; null = the company's text in the offer language */
  const [termsText, setTermsText] = useState<string | null>(() =>
    prefill && prefill.header.terms !== ctx.terms[prefill.header.language]
      ? prefill.header.terms
      : null,
  );
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; number: string; count: number } | null>(null);
  const [pending, startTransition] = useTransition();
  const [exporting, setExporting] = useState(false);

  const products = useMemo(() => new Map(ctx.products.map((p) => [p.name, p])), [ctx.products]);
  const costs = useMemo(() => new Map<string, QuoteCost>(Object.entries(ctx.costs)), [ctx.costs]);
  const env = useMemo(() => validationEnv(ctx.products, []), [ctx.products]);
  const needsAerosol = (product: string) =>
    product !== "" && env.recipeHasZe(product) && !env.zeProducts.has(product);
  const params = useMemo(
    () => ({ feePerTonne: ctx.feePerTonne, igfPerTonne: ctx.igfPerTonne }),
    [ctx.feePerTonne, ctx.igfPerTonne],
  );
  const customer = ctx.customers.find((c) => c.id === header.companyId) ?? null;

  /** typed text → number | null (empty) | undefined (not a number / negative) */
  const num = (text: string): number | null | undefined => {
    const v = parseNumber(text, locale);
    return typeof v === "number" && v < 0 ? undefined : v;
  };
  const fmt = (v: number | null | undefined, d = 2) =>
    v === null || v === undefined || !Number.isFinite(v) ? "—" : formatNumber(v, locale, d);
  const pct = (v: number | null | undefined) =>
    v === null || v === undefined || !Number.isFinite(v)
      ? "—"
      : `${formatNumber(v * 100, locale, 1)} %`;

  const computed = useMemo(
    () =>
      lines.map((l) => {
        const cnPct: Record<string, number> = {};
        for (const [c, text] of Object.entries(l.cn)) {
          const v = parseNumber(text, locale);
          if (typeof v === "number" && v >= 0 && v <= 100) cnPct[c] = v / 100;
        }
        const packages = parseNumber(l.packages, locale);
        const kgPerPackage = parseNumber(l.kgPerPackage, locale);
        const price = parseNumber(l.gasPrice, locale);
        const qty = packagesKg(
          typeof packages === "number" ? packages : null,
          typeof kgPerPackage === "number" ? kgPerPackage : null,
        );
        const extra = [l.royalty, l.containers, l.costPerContainer].map((x) =>
          parseNumber(x, locale),
        );
        const aerosol = parseNumber(l.aerosol, locale);
        const valid =
          l.product !== "" &&
          typeof packages === "number" &&
          Number.isInteger(packages) &&
          packages > 0 &&
          typeof kgPerPackage === "number" &&
          kgPerPackage > 0 &&
          typeof price === "number" &&
          price >= 0 &&
          extra.every((x) => x === null || (typeof x === "number" && x >= 0));
        const input: QuoteLineInput = {
          product: l.product,
          qty,
          gasPrice: typeof price === "number" ? price : null,
          chargeFee: l.chargeFee,
          chargeIgf: l.chargeIgf,
          royalty: extra[0] ?? 0,
          containers: extra[1] ?? 0,
          costPerContainer: extra[2] ?? 0,
          cnPct,
          include: l.include && valid,
        };
        const result: QuoteLineResult = quoteLine(input, products, costs, params);
        const payload: QuoteLinePayload | null = valid
          ? {
              product: l.product,
              formatCode: l.formatCode || null,
              packages: packages as number,
              kgPerPackage: kgPerPackage as number,
              gasPrice: input.gasPrice!,
              chargeFee: l.chargeFee,
              chargeIgf: l.chargeIgf && result.igfKg > 0,
              royalty: input.royalty,
              containers: input.containers,
              costPerContainer: input.costPerContainer,
              cnPct,
              aerosolPct:
                needsAerosol(l.product) &&
                typeof aerosol === "number" &&
                aerosol >= 0 &&
                aerosol <= 100
                  ? aerosol / 100
                  : null,
              include: l.include,
            }
          : null;
        return {
          line: l,
          input,
          result,
          payload,
          // packages and kg count for deposit and freight as soon as they are typed
          packages:
            l.product !== "" &&
            typeof packages === "number" &&
            Number.isInteger(packages) &&
            packages > 0
              ? packages
              : null,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- needsAerosol only reads env
    [lines, locale, products, costs, params, env],
  );
  const totals = quoteTotals(computed);
  // deposit and default freight: every ticked line with packages, even before its price is typed
  const ticked = computed.filter((c) => c.line.include && c.packages !== null);
  const deposits = packageDeposits(
    ticked.map((c) => ({ formatCode: c.line.formatCode || null, packages: c.packages })),
    ctx.formats,
  );
  const autoFreight = defaultFreight(
    ticked.reduce((a, c) => a + (c.input.qty ?? 0), 0),
    ctx,
  );
  const freightParsed = freightText === null ? autoFreight : num(freightText);
  const freight = typeof freightParsed === "number" ? freightParsed : null;
  const terms = termsText ?? ctx.terms[header.language];
  const formatLabel = (code: string) => {
    const f = ctx.formats.find((x) => x.code === code);
    return f ? (locale === "en" ? f.labelEn : f.labelEs) : code;
  };
  const year = Number(header.expectedDate.slice(0, 4));
  const quotaLeft = ctx.quotaRemaining[year];

  const update = (key: number, patch: Partial<LineState>) => {
    setDone(null);
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };
  const setHead = (patch: Partial<Header>) => {
    setDone(null);
    setHeader((h) => ({ ...h, ...patch }));
  };
  const changeLanguage = (language: "es" | "en") => {
    const other = TERMS[header.language];
    const next = TERMS[language];
    setHead({
      language,
      // swap the delivery terms only while they are still the other language's defaults
      incoterm:
        header.incoterm === "" || header.incoterm === other.incoterm
          ? ctx.incoterms.includes(next.incoterm)
            ? next.incoterm
            : header.incoterm
          : header.incoterm,
      place: header.place === "" || header.place === other.place ? next.place : header.place,
    });
  };

  const payload = (): QuotePayload | null => {
    const ls = computed.map((c) => c.payload).filter((p): p is QuoteLinePayload => p !== null);
    if (!header.companyId || ls.length === 0) return null;
    return {
      header: {
        companyId: header.companyId,
        language: header.language,
        incoterm: header.incoterm || null,
        place: header.place.trim() || null,
        expectedDate: header.expectedDate,
        notes: header.notes.trim() || null,
        freightEur: freight ?? 0,
        terms: terms.trim(),
      },
      lines: ls,
    };
  };

  const check = (): QuotePayload | null => {
    setError(null);
    if (!header.companyId) {
      setError(t("errors.customer"));
      return null;
    }
    const p = payload();
    if (!p || !p.lines.some((l) => l.include)) {
      setError(t("errors.noLines"));
      return null;
    }
    if (freight === null) {
      setError(t("errors.freight"));
      return null;
    }
    return p;
  };

  const errorText = (e: ConfirmQuoteError, product?: string) => {
    if (e === "invalid" && product) return t("errors.invalidProduct", { product });
    if (e === "missingCost" && limited)
      return t("errors.missingCostLimited", { product: product ?? "" });
    if (e === "missingCost" || e === "aerosol") return t(`errors.${e}`, { product: product ?? "" });
    return t(`errors.${e}`);
  };

  const download = async (format: "pdf" | "xlsx") => {
    const p = check();
    if (!p) return;
    setExporting(true);
    try {
      const res = await fetch("/api/export/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...p, format }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await saveResponseAsFile(res, `offer.${format}`);
    } catch {
      setError(t("actions.exportError"));
    } finally {
      setExporting(false);
    }
  };

  const confirm = () => {
    const p = check();
    if (!p) return;
    setConfirming(false);
    startTransition(async () => {
      const res = await confirmQuote(p);
      if (!res.ok) {
        setError(errorText(res.error, res.product));
        return;
      }
      setDone({ id: res.id, number: res.number, count: p.lines.filter((l) => l.include).length });
      router.refresh();
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
    });
  };

  const reset = () => {
    setDone(null);
    setError(null);
    setLines([emptyLine()]);
    setFreightText(null);
    setTermsText(null);
    setHeader((h) => ({ ...h, companyId: "", notes: "" }));
    router.replace("/quotes");
  };

  const fieldId = (name: string) => `${formId}-${name}`;
  /** columns of the lines table (for the rows that span it) */
  const cols = limited ? 12 : 20;
  const included = computed.filter((c) => c.input.include);

  return (
    <div className="flex flex-col gap-4">
      {!canEdit && <p className="text-muted-foreground text-sm">{t("readOnly")}</p>}

      <Card>
        <CardHeader>
          <CardTitle>{t("header.title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <Label htmlFor={fieldId("customer")}>{t("header.customer")}</Label>
            <select
              id={fieldId("customer")}
              data-testid="quote-customer"
              className="border-input bg-background h-8 rounded-md border px-2 text-sm"
              value={header.companyId}
              onChange={(e) => setHead({ companyId: e.target.value })}
            >
              <option value="">{t("header.chooseCustomer")}</option>
              {ctx.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.market ? ` · ${c.market}` : ""}
                </option>
              ))}
            </select>
            {customer && !customer.market && (
              <p className="text-destructive text-xs">{t("header.noMarket")}</p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={fieldId("language")}>{t("header.language")}</Label>
            <select
              id={fieldId("language")}
              data-testid="quote-language"
              className="border-input bg-background h-8 rounded-md border px-2 text-sm"
              value={header.language}
              onChange={(e) => changeLanguage(e.target.value === "en" ? "en" : "es")}
            >
              <option value="es">{t("header.es")}</option>
              <option value="en">{t("header.en")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={fieldId("incoterm")}>{t("header.incoterm")}</Label>
            <select
              id={fieldId("incoterm")}
              className="border-input bg-background h-8 rounded-md border px-2 text-sm"
              value={header.incoterm}
              onChange={(e) => setHead({ incoterm: e.target.value })}
            >
              <option value="">—</option>
              {ctx.incoterms.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={fieldId("place")}>{t("header.place")}</Label>
            <Input
              id={fieldId("place")}
              className="h-8"
              maxLength={80}
              value={header.place}
              onChange={(e) => setHead({ place: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={fieldId("date")}>{t("header.expectedDate")}</Label>
            <Input
              id={fieldId("date")}
              type="date"
              className="h-8"
              value={header.expectedDate}
              onChange={(e) => e.target.value && setHead({ expectedDate: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-3">
            <Label htmlFor={fieldId("notes")}>{t("header.notes")}</Label>
            <Input
              id={fieldId("notes")}
              className="h-8"
              maxLength={500}
              value={header.notes}
              onChange={(e) => setHead({ notes: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>{t("lines.title")}</CardTitle>
          <Button
            variant="outline"
            size="sm"
            data-testid="quote-add-line"
            disabled={lines.length >= 60}
            onClick={() => setLines((ls) => [...ls, emptyLine()])}
          >
            <Plus aria-hidden />
            {t("lines.add")}
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table
              className={cn(
                "w-full border-collapse text-sm",
                limited ? "min-w-[1040px]" : "min-w-[1800px]",
              )}
              data-testid="quote-lines"
            >
              <thead>
                <tr className="text-muted-foreground border-b text-left text-xs">
                  <th className="w-8 px-1 py-2" />
                  <th className="w-12 px-1 py-2">{t("lines.include")}</th>
                  <th className="px-1 py-2">{t("lines.product")}</th>
                  <th className="px-1 py-2">{t("lines.format")}</th>
                  <th className="px-1 py-2 text-right">{t("lines.packages")}</th>
                  <th className="px-1 py-2 text-right">{t("lines.kgPerPackage")}</th>
                  <th className="px-2 py-2 text-right">{t("lines.qty")}</th>
                  <th className="px-1 py-2 text-right">{t("lines.gasPrice")}</th>
                  <th className="px-2 py-2 text-right">{t("lines.feeKg")}</th>
                  <th className="px-2 py-2 text-right">{t("lines.igfKg")}</th>
                  <th className="px-2 py-2 text-right">{t("lines.customerPrice")}</th>
                  {!limited && (
                    <>
                      <th className="px-1 py-2 text-right">{t("lines.royalty")}</th>
                      <th className="px-1 py-2 text-right">{t("lines.containers")}</th>
                      <th className="px-1 py-2 text-right">{t("lines.costPerContainer")}</th>
                      <th className="px-2 py-2 text-right">{t("lines.costKg")}</th>
                      <th className="px-2 py-2 text-right">{t("lines.profitKg")}</th>
                      <th className="px-2 py-2 text-right">{t("lines.margin")}</th>
                      <th className="px-2 py-2 text-right">{t("lines.tco2eq")}</th>
                      <th className="px-2 py-2 text-right">{t("lines.eurPerT")}</th>
                    </>
                  )}
                  <th className="w-8 px-1 py-2" />
                </tr>
              </thead>
              <tbody>
                {computed.length === 0 && (
                  <tr>
                    <td colSpan={cols} className="text-muted-foreground px-2 py-4 text-center">
                      {t("lines.empty")}
                    </td>
                  </tr>
                )}
                {computed.map(({ line: l, input, result: r }, i) => {
                  const label = l.product || `#${i + 1}`;
                  const bad = (text: string) => text !== "" && num(text) === undefined;
                  const badPackages =
                    l.packages !== "" &&
                    !(Number.isInteger(num(l.packages)) && (num(l.packages) as number) > 0);
                  const aerosolMissing =
                    needsAerosol(l.product) && parseNumber(l.aerosol, locale) == null;
                  const hasIgf = l.product !== "" && r.igfKg > 0;
                  return (
                    <Fragment key={l.key}>
                      <tr
                        className={cn("border-b align-middle", !l.include && "bg-muted/50")}
                        data-testid={`quote-line-${i}`}
                      >
                        <td className="px-1 py-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-expanded={l.open}
                            aria-label={t("lines.showRecipe", { product: label })}
                            disabled={!l.product || (limited && !needsAerosol(l.product))}
                            onClick={() => update(l.key, { open: !l.open })}
                          >
                            {l.open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
                          </Button>
                        </td>
                        <td className="px-1 py-1 text-center">
                          <input
                            type="checkbox"
                            className="size-4 align-middle"
                            aria-label={`${t("lines.include")} ${label}`}
                            checked={l.include}
                            onChange={(e) => update(l.key, { include: e.target.checked })}
                          />
                        </td>
                        <td className="px-1 py-1">
                          <select
                            aria-label={`${t("lines.product")} ${i + 1}`}
                            data-testid="quote-product"
                            className="border-input bg-background h-8 w-40 rounded-md border px-2 text-sm"
                            value={l.product}
                            onChange={(e) =>
                              update(l.key, { product: e.target.value, cn: {}, chargeIgf: false })
                            }
                          >
                            <option value="">{t("lines.chooseProduct")}</option>
                            {ctx.products.map((p) => (
                              <option key={p.name} value={p.name}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1 py-1">
                          <select
                            aria-label={`${t("lines.format")} ${label}`}
                            data-testid="quote-format"
                            className="border-input bg-background h-8 w-40 rounded-md border px-2 text-sm"
                            value={l.formatCode}
                            onChange={(e) => update(l.key, { formatCode: e.target.value })}
                          >
                            <option value="">—</option>
                            {ctx.formats.map((f) => (
                              <option key={f.code} value={f.code}>
                                {locale === "en" ? f.labelEn : f.labelEs}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1 py-1">
                          <Input
                            inputMode="numeric"
                            data-testid="quote-packages"
                            aria-label={`${t("lines.packages")} ${label}`}
                            aria-invalid={badPackages || undefined}
                            className={cn(inputCls, "w-20")}
                            value={l.packages}
                            onChange={(e) => update(l.key, { packages: e.target.value })}
                          />
                        </td>
                        <td className="px-1 py-1">
                          <Input
                            inputMode="decimal"
                            data-testid="quote-kgPerPackage"
                            aria-label={`${t("lines.kgPerPackage")} ${label}`}
                            aria-invalid={bad(l.kgPerPackage) || undefined}
                            className={cn(inputCls, "w-24")}
                            value={l.kgPerPackage}
                            onChange={(e) => update(l.key, { kgPerPackage: e.target.value })}
                          />
                        </td>
                        <td className={calcCls} data-testid="quote-kg">
                          {fmt(input.qty, 0)}
                        </td>
                        <td className="px-1 py-1">
                          <Input
                            inputMode="decimal"
                            data-testid="quote-gasPrice"
                            aria-label={`${t("lines.gasPrice")} ${label}`}
                            aria-invalid={bad(l.gasPrice) || undefined}
                            className={cn(inputCls, "w-24")}
                            value={l.gasPrice}
                            onChange={(e) => update(l.key, { gasPrice: e.target.value })}
                          />
                        </td>
                        <td className="px-2 py-1">
                          <label className="flex items-center justify-end gap-2 whitespace-nowrap tabular-nums">
                            <input
                              type="checkbox"
                              className="size-4"
                              data-testid="quote-chargeFee"
                              aria-label={`${t("lines.chargeFee")} ${label}`}
                              checked={l.chargeFee}
                              disabled={!l.product}
                              onChange={(e) => update(l.key, { chargeFee: e.target.checked })}
                            />
                            <span
                              data-testid="quote-feeKg"
                              className={cn(!l.chargeFee && "text-muted-foreground line-through")}
                            >
                              {fmt(l.product ? r.feeKg : null)}
                            </span>
                          </label>
                        </td>
                        <td className="px-2 py-1">
                          <label className="flex items-center justify-end gap-2 whitespace-nowrap tabular-nums">
                            <input
                              type="checkbox"
                              className="size-4"
                              data-testid="quote-chargeIgf"
                              aria-label={`${t("lines.chargeIgf")} ${label}`}
                              checked={l.chargeIgf && hasIgf}
                              disabled={!hasIgf}
                              onChange={(e) => update(l.key, { chargeIgf: e.target.checked })}
                            />
                            <span
                              data-testid="quote-igfKg"
                              className={cn(
                                !(l.chargeIgf && hasIgf) && "text-muted-foreground line-through",
                              )}
                            >
                              {fmt(l.product ? r.igfKg : null)}
                            </span>
                          </label>
                        </td>
                        <td
                          className={cn(calcCls, "font-medium")}
                          data-testid="quote-customerPrice"
                        >
                          {fmt(r.customerPriceKg)}
                        </td>
                        {(["royalty", "containers", "costPerContainer"] as const)
                          .filter(() => !limited)
                          .map((k) => (
                            <td key={k} className="px-1 py-1">
                              <Input
                                inputMode="decimal"
                                aria-label={`${t(`lines.${k}`)} ${label}`}
                                aria-invalid={bad(l[k]) || undefined}
                                className={cn(inputCls, "w-24")}
                                value={l[k]}
                                onChange={(e) => update(l.key, { [k]: e.target.value })}
                              />
                            </td>
                          ))}
                        {!limited && (
                          <>
                            <td className={calcCls} data-testid="quote-costKg">
                              {r.missingCost.length > 0 ? (
                                <span className="text-destructive font-medium">
                                  {t("lines.missingCost", { list: r.missingCost.join(", ") })}
                                </span>
                              ) : (
                                fmt(l.product ? r.costKg : null)
                              )}
                            </td>
                            <td
                              className={cn(calcCls, (r.profitKg ?? 0) < 0 && "text-destructive")}
                              data-testid="quote-profitKg"
                            >
                              {fmt(r.profitKg)}
                            </td>
                            <td
                              className={cn(calcCls, (r.profitPct ?? 0) < 0 && "text-destructive")}
                            >
                              {pct(r.profitPct)}
                            </td>
                            <td className={calcCls} data-testid="quote-tco2eq">
                              {fmt(l.product && input.qty ? r.tco2eq : null, 0)}
                            </td>
                            <td className={calcCls}>{fmt(r.eurPerTco2eq, 0)}</td>
                          </>
                        )}
                        <td className="px-1 py-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("lines.remove", { product: label })}
                            onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        </td>
                      </tr>
                      {aerosolMissing && !l.open && (
                        <tr>
                          <td />
                          <td colSpan={cols - 1} className="text-destructive px-1 pb-1 text-xs">
                            {t("lines.needsAerosol")}
                          </td>
                        </tr>
                      )}
                      {l.open && l.product && (
                        <tr className="bg-muted/20 border-b">
                          <td />
                          <td colSpan={cols - 1} className="px-2 py-3">
                            <RecipePanel
                              result={r}
                              line={l}
                              needsAerosol={needsAerosol(l.product)}
                              limited={limited}
                              locale={locale}
                              onCn={(component, text) =>
                                update(l.key, { cn: { ...l.cn, [component]: text } })
                              }
                              onAerosol={(text) => update(l.key, { aerosol: text })}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div
            className="mt-4 flex flex-wrap items-start gap-x-10 gap-y-4 text-sm"
            data-testid="quote-extras"
          >
            <div className="flex flex-col gap-1">
              <span className="text-muted-foreground text-xs">{t("extras.deposit")}</span>
              {deposits.length === 0 ? (
                <span className="text-muted-foreground">{t("extras.noDeposit")}</span>
              ) : (
                <ul className="flex flex-col gap-0.5 tabular-nums" data-testid="quote-deposits">
                  {deposits.map((d) => (
                    <li key={d.formatCode}>
                      {t("extras.depositLine", {
                        format: formatLabel(d.formatCode),
                        count: d.packages,
                        unit: fmt(d.unitEur, 0),
                        amount: fmt(d.amount, 0),
                      })}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={fieldId("freight")} className="text-muted-foreground text-xs">
                {t("extras.freight")}
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id={fieldId("freight")}
                  inputMode="decimal"
                  data-testid="quote-freight"
                  aria-invalid={freight === null || undefined}
                  className="h-8 w-24 text-right tabular-nums"
                  value={freightText ?? formatNumberRaw(autoFreight, locale)}
                  onChange={(e) => {
                    setDone(null);
                    setFreightText(e.target.value);
                  }}
                />
                <span aria-hidden>€</span>
                <span className="text-muted-foreground text-xs" data-testid="quote-freight-hint">
                  {freight === 0 ? t("extras.included") : null}
                </span>
                {freightText !== null && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8"
                    onClick={() => setFreightText(null)}
                  >
                    {t("extras.freightDefault")}
                  </Button>
                )}
              </div>
              <p className="text-muted-foreground max-w-sm text-xs">
                {t("extras.freightHint", {
                  amount: fmt(ctx.freightEur, 0),
                  kg: fmt(ctx.freightFreeFromKg, 0),
                })}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("totals.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl
            className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6"
            data-testid="quote-totals"
          >
            {(
              [
                ["lines", String(totals.lines)],
                ["qty", fmt(totals.qty, 0)],
                ["revenue", fmt(totals.revenue, 0)],
                ["cost", fmt(totals.cost, 0)],
                ["shipment", fmt(totals.shipment, 0)],
                ["profit", fmt(totals.profit, 0)],
                ["margin", pct(totals.profitPct)],
                ["tco2eq", fmt(totals.tco2eq, 0)],
                ["profitCn", fmt(totals.profitCn, 0)],
                ["eurPerT", fmt(totals.eurPerTco2eq, 0)],
              ] as const
            )
              .filter(([k]) => !limited || k === "lines" || k === "qty" || k === "revenue")
              .map(([k, v]) => (
                <div key={k}>
                  <dt className="text-muted-foreground text-xs">{t(`totals.${k}`)}</dt>
                  <dd className="font-medium tabular-nums" data-testid={`quote-total-${k}`}>
                    {v}
                  </dd>
                </div>
              ))}
            {!limited && (
              <div>
                <dt className="text-muted-foreground text-xs">{t("totals.quota", { year })}</dt>
                <dd className="font-medium tabular-nums">
                  {quotaLeft === null || quotaLeft === undefined
                    ? t("totals.noQuota")
                    : fmt(quotaLeft, 0)}
                </dd>
              </div>
            )}
            {typeof quotaLeft === "number" && (
              <div>
                <dt className="text-muted-foreground text-xs">{t("totals.quotaAfter")}</dt>
                <dd
                  className={cn(
                    "font-medium tabular-nums",
                    quotaLeft - totals.tco2eq < 0 && "text-destructive",
                  )}
                >
                  {fmt(quotaLeft - totals.tco2eq, 0)}
                </dd>
              </div>
            )}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle>
              <label htmlFor={fieldId("terms")}>{t("terms.title")}</label>
            </CardTitle>
            <p className="text-muted-foreground text-sm">
              {ctx.terms[header.language].trim() ? t("terms.hint") : t("terms.none")}
            </p>
          </div>
          {termsText !== null && canEdit && (
            <Button
              variant="outline"
              size="sm"
              data-testid="quote-terms-reset"
              onClick={() => {
                setDone(null);
                setTermsText(null);
              }}
            >
              {t("terms.reset")}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <textarea
            id={fieldId("terms")}
            data-testid="quote-terms"
            rows={8}
            maxLength={8000}
            readOnly={!canEdit}
            className="border-input focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-lg border bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:ring-3"
            value={terms}
            onChange={(e) => {
              setDone(null);
              setTermsText(e.target.value);
            }}
          />
          {termsText !== null && (
            <p className="text-muted-foreground mt-1 text-xs" data-testid="quote-terms-edited">
              {t("terms.edited")}
            </p>
          )}
        </CardContent>
      </Card>

      {error && <FormMessage kind="error">{error}</FormMessage>}
      {done && (
        <div className="flex flex-col gap-2" data-testid="quote-done">
          <FormMessage kind="success">
            {t("confirm.done", { number: done.number, count: done.count })}
          </FormMessage>
          <div className="flex flex-wrap gap-2">
            <a
              className="border-input bg-background hover:bg-muted inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm"
              href={`/api/export/quote?id=${done.id}&format=pdf`}
              download
            >
              <FileText className="size-4" aria-hidden />
              {t("actions.pdf")} {done.number}
            </a>
            <a
              className="border-input bg-background hover:bg-muted inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm"
              href={`/api/export/quote?id=${done.id}&format=xlsx`}
              download
            >
              <FileSpreadsheet className="size-4" aria-hidden />
              {t("actions.excel")} {done.number}
            </a>
            <Link
              href="/quotes/offers"
              className="text-brand-text inline-flex h-8 items-center px-2 text-sm underline-offset-4 hover:underline"
            >
              {t("confirm.openOffers")}
            </Link>
            <Button variant="outline" size="sm" className="h-8" onClick={reset}>
              {t("actions.newQuote")}
            </Button>
          </div>
        </div>
      )}

      {canEdit && !done && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            data-testid="quote-pdf"
            disabled={exporting}
            onClick={() => void download("pdf")}
          >
            <FileText aria-hidden />
            {t("actions.pdf")}
          </Button>
          <Button
            variant="outline"
            data-testid="quote-xlsx"
            disabled={exporting}
            onClick={() => void download("xlsx")}
          >
            <FileSpreadsheet aria-hidden />
            {t("actions.excel")}
          </Button>
          <Button
            data-testid="quote-confirm"
            disabled={pending || included.length === 0}
            onClick={() => check() && setConfirming(true)}
          >
            {pending ? t("actions.confirming") : t("actions.confirm")}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        variant="default"
        title={t("confirm.title")}
        body={t("confirm.body", {
          count: included.length,
          customer: customer?.name ?? "",
          date: formatDate(header.expectedDate, locale),
          total: fmt(totals.revenue, 0),
        })}
        confirmLabel={t("confirm.ok")}
        cancelLabel={t("confirm.cancel")}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}

/** Recipe of a line: share, GWP, costs per origin and the editable % CN of each component. */
function RecipePanel(props: {
  result: QuoteLineResult;
  line: LineState;
  needsAerosol: boolean;
  /** quote-only role: only the aerosol grade, no recipe, costs or CN split */
  limited: boolean;
  locale: GridLocale;
  onCn: (component: string, text: string) => void;
  onAerosol: (text: string) => void;
}) {
  const { result, line, locale } = props;
  const t = useTranslations("quotes.recipe");
  const id = useId();
  const fmt = (v: number | null, d = 2) => (v === null ? "—" : formatNumber(v, locale, d));
  return (
    <div className="flex flex-wrap items-start gap-6">
      {!props.limited && (
        <table className="text-sm" data-testid="quote-recipe">
          <thead>
            <tr className="text-muted-foreground text-left text-xs">
              <th className="px-2 py-1">{t("component")}</th>
              <th className="px-2 py-1 text-right">{t("share")}</th>
              <th className="px-2 py-1 text-right">{t("gwp")}</th>
              <th className="px-2 py-1 text-right">{t("costEu")}</th>
              <th className="px-2 py-1 text-right">{t("costCn")}</th>
              <th className="px-2 py-1 text-right">{t("cnPct")}</th>
              <th className="px-2 py-1 text-right">{t("contribution")}</th>
            </tr>
          </thead>
          <tbody>
            {result.components.map((c) => (
              <tr key={c.component}>
                <td className="px-2 py-1 font-medium">{c.component}</td>
                <td className="px-2 py-1 text-right tabular-nums">
                  {formatNumber(c.share * 100, locale, 1)} %
                </td>
                <td className="px-2 py-1 text-right tabular-nums">{fmt(c.gwp, 0)}</td>
                <td className="px-2 py-1 text-right tabular-nums">{fmt(c.costEu, 2)}</td>
                <td className="px-2 py-1 text-right tabular-nums">{fmt(c.costCn, 2)}</td>
                <td className="px-2 py-1 text-right">
                  {c.canCn ? (
                    <span className="inline-flex items-center gap-1">
                      <Input
                        inputMode="decimal"
                        aria-label={`${t("cnPct")} ${c.component}`}
                        data-testid={`quote-cn-${c.component}`}
                        className="h-7 w-16 text-right tabular-nums"
                        value={line.cn[c.component] ?? formatNumberRaw(c.cnPct * 100, locale)}
                        onChange={(e) => props.onCn(c.component, e.target.value)}
                      />
                      <span aria-hidden>%</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-xs">{t("euOnly")}</span>
                  )}
                </td>
                <td
                  className={cn(
                    "px-2 py-1 text-right tabular-nums",
                    c.costKg === null && c.share >= 0.05 && "text-destructive",
                  )}
                >
                  {fmt(c.costKg, 2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {props.needsAerosol && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-aerosol`}>{t("aerosol")}</Label>
          <span className="inline-flex items-center gap-1">
            <Input
              id={`${id}-aerosol`}
              inputMode="decimal"
              data-testid="quote-aerosol"
              className="h-8 w-20 text-right tabular-nums"
              value={line.aerosol}
              onChange={(e) => props.onAerosol(e.target.value)}
            />
            <span aria-hidden>%</span>
          </span>
          <p className="text-muted-foreground max-w-xs text-xs">{t("aerosolHint")}</p>
        </div>
      )}
    </div>
  );
}
