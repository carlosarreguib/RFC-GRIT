import { getLocale, getTranslations } from "next-intl/server";
import { purchaseForecast, type ForecastView } from "@/engine";
import type { GridLocale } from "@/components/grid/parsers";
import { FilterBar, type FilterField } from "@/components/view/filter-bar";
import { MonthTable } from "@/components/view/month-table";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { makeFmt } from "@/lib/view/format";

const VIEWS: ForecastView[] = ["Counted", "Confirmed only", "Forecast only"];
const one = (v: string | string[] | undefined) => {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s !== "All" ? s : undefined;
};

export default async function PurchaseForecastPage({
  searchParams,
}: PageProps<"/purchase-forecast">) {
  await requireUser();
  const sp = await searchParams;
  const locale = (await getLocale()) as GridLocale;
  const t = await getTranslations("forecast");
  const f = makeFmt(locale);
  const r = await getEngineResult();

  const purchases = r.movements.filter((m) => m.source === "Purchases" && m.type === "Purchase");
  const years = [
    ...new Set([Number(r.currentMonth.slice(0, 4)), ...purchases.map((m) => m.year)]),
  ].sort();
  const year = Number(one(sp.year)) || Number(r.currentMonth.slice(0, 4));
  const origin = one(sp.origin) as "EU" | "CN" | undefined;
  const view = (
    VIEWS.includes(one(sp.view) as ForecastView) ? one(sp.view) : "Counted"
  ) as ForecastView;
  const category = one(sp.category);
  const product = one(sp.product);
  const supplier = one(sp.supplier);

  const res = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, {
    year,
    origin,
    category,
    product,
    supplier,
    view,
  });

  const uniq = (xs: Array<string | null>) =>
    [...new Set(xs.filter((x): x is string => !!x))]
      .sort((a, b) => a.localeCompare(b))
      .map((v) => ({ value: v, label: v }));
  const fields: FilterField[] = [
    {
      key: "year",
      label: t("f.year"),
      kind: "select",
      required: true,
      options: years.map((y) => ({ value: String(y), label: String(y) })),
    },
    {
      key: "origin",
      label: t("f.origin"),
      kind: "select",
      options: [
        { value: "EU", label: "EU" },
        { value: "CN", label: "CN" },
      ],
    },
    {
      key: "category",
      label: t("f.category"),
      kind: "select",
      options: ["HFC", "HFO", "HC", "Others"].map((v) => ({ value: v, label: v })),
    },
    {
      key: "product",
      label: t("f.product"),
      kind: "select",
      options: uniq(purchases.map((m) => m.product)),
    },
    {
      key: "supplier",
      label: t("f.supplier"),
      kind: "select",
      options: uniq(purchases.map((m) => m.company)),
    },
    {
      key: "view",
      label: t("f.view"),
      kind: "select",
      required: true,
      options: VIEWS.map((v) => ({ value: v, label: t(`views.${v}` as never) })),
    },
  ];
  const values = {
    year: String(year),
    origin: origin ?? "",
    category: category ?? "",
    product: product ?? "",
    supplier: supplier ?? "",
    view,
  };

  const originRows = (["EU", "CN", "Total"] as const).map((k) => ({
    label: k === "Total" ? t("total") : k,
    months: res.byOrigin[k].months,
    total: res.byOrigin[k].total,
    strong: k === "Total",
  }));
  const quota = res.cnQuotaView;
  const annual = res.cnQuota.annualQuota;
  const quotaRows = [
    {
      label: t("quota.tco2eq"),
      months: quota.map((m) => m.tco2eq),
      total: quota.reduce((a, m) => a + m.tco2eq, 0),
    },
    {
      label: t("quota.cumulative"),
      months: quota.map((m) => m.cumulative),
      total: quota[11]?.cumulative ?? 0,
    },
    ...(annual === null
      ? []
      : [
          {
            label: t("quota.remaining"),
            months: quota.map((m) => m.remaining ?? 0),
            total: quota[11]?.remaining ?? 0,
          },
          {
            label: t("quota.used"),
            months: quota.map((m) => (m.pctUsed ?? 0) * 100),
            total: (quota[11]?.pctUsed ?? 0) * 100,
          },
        ]),
  ];
  const calRows = res.calendar.map((c) => ({
    group: c.category,
    label: c.label,
    months: c.months,
    total: c.total,
    extra: [c.tco2eq],
  }));

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("purchaseTitle")}</h1>
        <p className="text-muted-foreground text-sm">{t("purchaseSubtitle")}</p>
      </div>
      <Card>
        <CardContent className="pt-4">
          <FilterBar fields={fields} values={values} />
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-2 text-lg font-semibold">{t("byOrigin")}</h2>
        <MonthTable
          testId="pf-origin"
          year={year}
          currentMonth={r.currentMonth}
          f={f}
          rows={originRows}
          labelHeader={t("origin")}
          totalHeader={t("total")}
        />
        <p className="text-muted-foreground mt-1 text-xs">{t("zeNote")}</p>
      </div>

      <div>
        <h2 className="mb-2 text-lg font-semibold">{t("quota.title", { year })}</h2>
        <MonthTable
          testId="pf-quota"
          year={year}
          currentMonth={r.currentMonth}
          f={f}
          rows={quotaRows}
          labelHeader={t("quota.row")}
          totalHeader={t("year")}
          decimals={1}
        />
        <p className="text-muted-foreground mt-1 text-xs">
          {annual === null ? t("quota.none") : t("quota.annual", { value: f.n(annual, 1) })}
        </p>
      </div>

      <div>
        <h2 className="mb-2 text-lg font-semibold">{t("byProduct")}</h2>
        <MonthTable
          testId="pf-calendar"
          year={year}
          currentMonth={r.currentMonth}
          f={f}
          rows={calRows}
          groupHeader={t("f.category")}
          labelHeader={t("f.product")}
          totalHeader={t("totalKg")}
          extraHeaders={["tCO2eq"]}
        />
      </div>
    </section>
  );
}
