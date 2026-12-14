import { getLocale, getTranslations } from "next-intl/server";
import { salesForecast, type ForecastView } from "@/engine";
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

export default async function SalesForecastPage({ searchParams }: PageProps<"/sales-forecast">) {
  await requireUser();
  const sp = await searchParams;
  const locale = (await getLocale()) as GridLocale;
  const t = await getTranslations("forecast");
  const f = makeFmt(locale);
  const r = await getEngineResult();

  const sales = r.movements.filter((m) => m.source === "Sales" && m.type === "Sale");
  const years = [
    ...new Set([Number(r.currentMonth.slice(0, 4)), ...sales.map((m) => m.year)]),
  ].sort();
  const year = Number(one(sp.year)) || Number(r.currentMonth.slice(0, 4));
  const view = (
    VIEWS.includes(one(sp.view) as ForecastView) ? one(sp.view) : "Counted"
  ) as ForecastView;
  const reclaimed = one(sp.reclaimed);
  const filters = {
    year,
    channel: one(sp.channel),
    market: one(sp.market),
    category: one(sp.category),
    product: one(sp.product),
    customer: one(sp.customer),
    rep: one(sp.rep),
    reclaimed: reclaimed === undefined ? undefined : reclaimed === "Yes",
    view,
  };
  const res = salesForecast(r.movements, filters);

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
      key: "channel",
      label: t("f.channel"),
      kind: "select",
      options: ["Integration", "Distribution"].map((v) => ({ value: v, label: v })),
    },
    {
      key: "market",
      label: t("f.market"),
      kind: "select",
      options: r.input.markets.map((m) => ({ value: m.name, label: m.name })),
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
      options: uniq(sales.map((m) => m.product)),
    },
    {
      key: "customer",
      label: t("f.customer"),
      kind: "select",
      options: uniq(sales.map((m) => m.company)),
    },
    { key: "rep", label: t("f.rep"), kind: "select", options: uniq(sales.map((m) => m.rep)) },
    {
      key: "reclaimed",
      label: t("f.reclaimed"),
      kind: "select",
      options: [
        { value: "Yes", label: t("yes") },
        { value: "No", label: t("no") },
      ],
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
    channel: filters.channel ?? "",
    market: filters.market ?? "",
    category: filters.category ?? "",
    product: filters.product ?? "",
    customer: filters.customer ?? "",
    rep: filters.rep ?? "",
    reclaimed: reclaimed ?? "",
    view,
  };

  const channelRows = [
    { ...res.byChannel.Distribution, label: "Distribution" },
    { ...res.byChannel.Integration, label: "Integration" },
    { ...res.byChannel.Total, label: t("total"), strong: true },
    { ...res.byChannel.Reclaimed, label: t("ofWhichReclaimed") },
  ];
  const calRows = res.calendar.map((c) => ({
    group: c.category,
    label: c.label,
    months: c.months,
    total: c.total,
  }));

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("salesTitle")}</h1>
        <p className="text-muted-foreground text-sm">{t("salesSubtitle")}</p>
      </div>
      <Card>
        <CardContent className="pt-4">
          <FilterBar fields={fields} values={values} />
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-2 text-lg font-semibold">{t("byChannel")}</h2>
        <MonthTable
          testId="sf-channel"
          year={year}
          currentMonth={r.currentMonth}
          f={f}
          rows={channelRows}
          labelHeader={t("channel")}
          totalHeader={t("total")}
        />
      </div>

      <div>
        <h2 className="mb-2 text-lg font-semibold">{t("byProductKey")}</h2>
        <MonthTable
          testId="sf-calendar"
          year={year}
          currentMonth={r.currentMonth}
          f={f}
          rows={calRows}
          groupHeader={t("f.category")}
          labelHeader={t("productKey")}
          totalHeader={t("totalKg")}
        />
      </div>
    </section>
  );
}
