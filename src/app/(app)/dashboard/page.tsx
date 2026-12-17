import { pageTitle } from "@/lib/page-title";
import Link from "next/link";
import { Euro, Scale, ShieldCheck, Target, type LucideIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { dashboard } from "@/engine";
import type { GridLocale } from "@/components/grid/parsers";
import { ChartCard } from "@/components/view/chart-card";
import { FilterBar, type FilterField } from "@/components/view/filter-bar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ExportLinks } from "@/components/view/export-links";
import { requireUser } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { dashboardOptions, parseDashboardFilters } from "@/lib/view/dashboard-params";
import { isNegative, makeFmt } from "@/lib/view/format";
import { MonthlyBars, MonthlyLines, RankedBars } from "./charts";

function Kpi({
  label,
  value,
  unit,
  testId,
  alert,
}: {
  label: string;
  value: string;
  unit?: string;
  testId: string;
  /** the value needs attention (stock break, quota exceeded) */
  alert?: boolean;
}) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd
        className={`mt-0.5 text-xl font-semibold tabular-nums ${alert ? "text-red-700 dark:text-red-400" : ""}`}
      >
        {value || "—"}
        {value && unit && (
          <span className="text-muted-foreground ml-1 text-xs font-normal">{unit}</span>
        )}
      </dd>
    </div>
  );
}

function KpiGroup({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card rounded-xl border p-4">
      <h2 className="text-muted-foreground mb-3 flex items-center gap-2 text-xs font-medium tracking-wide uppercase">
        <Icon className="text-brand-text size-4" aria-hidden />
        {title}
      </h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">{children}</dl>
    </section>
  );
}

export const generateMetadata = () => pageTitle("nav.dashboard");

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  await requireUser();
  const sp = await searchParams;
  const locale = (await getLocale()) as GridLocale;
  const t = await getTranslations("dashboard");
  const f = makeFmt(locale);
  const r = await getEngineResult();
  const filters = parseDashboardFilters(sp);
  const d = dashboard(
    {
      movements: r.movements,
      rfc: r.rfc,
      settings: r.input.settings,
      currentMonth: r.currentMonth,
    },
    filters,
  );
  const k = d.kpis;
  const pendingInventory = new Set(
    r.rfc.rows.filter((x) => !x.def.isTotal && x.openingPendingInventory).map((x) => x.def.key),
  );
  const opt = dashboardOptions(r);

  // ----- filters (values mirror the URL)
  const raw = (key: string) => {
    const v = sp[key];
    const s = Array.isArray(v) ? v[0] : v;
    return s && s !== "All" ? s : "";
  };
  const keys = [
    "type",
    "product",
    "category",
    "year",
    "month",
    "status",
    "company",
    "rep",
    "market",
    "channel",
    "origin",
    "reclaimed",
    "incoterm",
    "minKg",
    "maxKg",
    "minPrice",
    "maxPrice",
    "stock",
  ];
  const values = Object.fromEntries(keys.map((x) => [x, raw(x)]));
  const select = (key: string, options: Array<{ value: string; label: string }>): FilterField => ({
    key,
    label: t(`f.${key}` as never),
    kind: "select",
    options,
  });
  const fields: FilterField[] = [
    select("type", opt.type),
    select("product", opt.product),
    select("category", opt.category),
    select("year", opt.year),
    select(
      "month",
      Array.from({ length: 12 }, (_, i) => ({
        value: String(i + 1),
        label: f.monthShort(2000, i + 1),
      })),
    ),
    select("status", opt.status),
    select("company", opt.company),
    select("rep", opt.rep),
    select("market", opt.market),
    select("channel", opt.channel),
    select("origin", opt.origin),
    select("reclaimed", [
      { value: "Yes", label: t("yes") },
      { value: "No", label: t("no") },
    ]),
    select("incoterm", opt.incoterm),
    { key: "minKg", label: t("f.minKg"), kind: "number" },
    { key: "maxKg", label: t("f.maxKg"), kind: "number" },
    { key: "minPrice", label: t("f.minPrice"), kind: "number" },
    { key: "maxPrice", label: t("f.maxPrice"), kind: "number" },
    select("stock", opt.stock),
  ];

  // ----- chart data
  const yr = d.chartYear;
  const monthLabel = (m: number) => f.monthShort(yr, m);
  const salesPurchases = d.salesVsPurchases.map((x) => ({
    label: monthLabel(x.month),
    salesT: x.salesT,
    purchasesT: x.purchasesT,
  }));
  const top = d.topCustomers.map((c) => ({ name: c.customer, value: c.kEur }));
  const quotaSeries = d.quota.months.map((m, i) => ({
    label: monthLabel(m.month),
    actual: d.quota.months.slice(0, i + 1).reduce((a, x) => a + x.actual, 0),
    planned: m.cumulative,
  }));
  const margin = d.marginByMonth.map((x) => ({ label: monthLabel(x.month), kEur: x.kEur }));
  const stockSeries = d.stockProjection.map((s, i) => ({ key: `s${i}`, name: s.name }));
  const stockData: Array<Record<string, string | number | null>> = r.rfc.months.map((mk, idx) => ({
    label: f.month(mk),
    ...Object.fromEntries(d.stockProjection.map((s, i) => [`s${i}`, s.points[idx]?.value ?? null])),
  }));

  const tableLabel = t("viewTable");
  const q = r.quality;
  const check = (label: string, n: number, href?: string, testId?: string) => (
    <li className="flex items-center justify-between gap-3" data-testid={testId}>
      <span>{label}</span>
      {href && n > 0 ? (
        <Link
          href={href}
          className="text-brand-text font-semibold underline-offset-2 hover:underline"
        >
          {n}
        </Link>
      ) : (
        <span className={n > 0 ? "font-semibold" : "text-muted-foreground"}>{n}</span>
      )}
    </li>
  );

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle", { year: yr })}</p>
        </div>
        <ExportLinks kind="dashboard" params={sp} />
      </div>

      <Card>
        <CardContent className="pt-4">
          <FilterBar fields={fields} values={values} primary={6} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4" data-testid="kpis">
        <KpiGroup title={t("kpiGroups.volume")} icon={Scale}>
          <Kpi
            testId="kpi-sales-t"
            label={t("kpi.salesT")}
            value={f.n(k.countedSalesT, 1)}
            unit="t"
          />
          <Kpi
            testId="kpi-sales-keur"
            label={t("kpi.salesKEur")}
            value={f.n(k.countedSalesKEur, 0)}
            unit="k€"
          />
          <Kpi
            testId="kpi-purchases-t"
            label={t("kpi.purchasesT")}
            value={f.n(k.countedPurchasesT, 1)}
            unit="t"
          />
          <Kpi
            testId="kpi-purchases-keur"
            label={t("kpi.purchasesKEur")}
            value={f.n(k.countedPurchasesKEur, 0)}
            unit="k€"
          />
        </KpiGroup>
        <KpiGroup title={t("kpiGroups.prices")} icon={Euro}>
          <Kpi
            testId="kpi-avg-sales"
            label={t("kpi.avgSales")}
            value={f.n(k.avgSalesPrice, 2)}
            unit="€/kg"
          />
          <Kpi
            testId="kpi-avg-purchase"
            label={t("kpi.avgPurchase")}
            value={f.n(k.avgPurchasePrice, 2)}
            unit="€/kg"
          />
          <Kpi
            testId="kpi-margin"
            label={t("kpi.margin")}
            value={f.n(k.marginKEur, 0)}
            unit="k€"
            alert={isNegative(k.marginKEur)}
          />
          <Kpi
            testId="kpi-margin-pct"
            label={t("kpi.marginPct")}
            value={k.marginPct === null ? "" : f.pct(k.marginPct)}
            alert={isNegative(k.marginPct)}
          />
        </KpiGroup>
        <KpiGroup title={t("kpiGroups.pipeline")} icon={Target}>
          <Kpi
            testId="kpi-gross"
            label={t("kpi.gross")}
            value={f.n(k.grossOfferedKEur, 0)}
            unit="k€"
          />
          <Kpi
            testId="kpi-pipeline"
            label={t("kpi.pipeline")}
            value={f.n(k.weightedPipelineKEur, 0)}
            unit="k€"
          />
          <Kpi
            testId="kpi-conversion"
            label={t("kpi.conversion")}
            value={k.conversion === null ? "" : f.pct(k.conversion)}
          />
          <Kpi testId="kpi-lines" label={t("kpi.lines")} value={f.n(k.lines, 0)} />
        </KpiGroup>
        <KpiGroup title={t("kpiGroups.control")} icon={ShieldCheck}>
          <Kpi
            testId="kpi-breaks"
            label={t("kpi.breaks")}
            value={f.n(k.positionsWithBreak, 0)}
            alert={k.positionsWithBreak > 0}
          />
          <Kpi
            testId="kpi-quota-left"
            label={t("kpi.quotaLeft")}
            value={f.n(k.remainingQuota, 0)}
            unit="tCO2eq"
            alert={isNegative(k.remainingQuota)}
          />
          <Kpi
            testId="kpi-reclaimed"
            label={t("kpi.reclaimed")}
            value={f.n(k.reclaimedSalesT, 1)}
            unit="t"
          />
          <Kpi
            testId="kpi-sales-margin"
            label={t("kpi.salesWithMargin")}
            value={f.n(k.salesWithMargin, 0)}
          />
        </KpiGroup>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card data-testid="data-checks">
          <CardHeader>
            <CardTitle>{t("checks.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm">
              {check(
                t("checks.purchases"),
                q.purchasesWithMissing.length,
                "/purchases?issues=1",
                "check-purchases",
              )}
              {check(
                t("checks.sales"),
                q.salesWithMissing.length,
                "/sales?issues=1",
                "check-sales",
              )}
              {check(t("checks.total"), q.totalLinesToReview, undefined, "check-total")}
              {check(
                t("checks.recipes"),
                q.productsRecipeNot100.length,
                "/products",
                "check-recipes",
              )}
            </ul>
            <p className="text-muted-foreground mt-3 text-xs">{t("checks.hint")}</p>
          </CardContent>
        </Card>

        <Card data-testid="alarms">
          <CardHeader>
            <CardTitle>{t("alarms.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            {d.alarms.breaks.length === 0 ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">{t("alarms.none")}</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-muted-foreground text-left text-xs">
                  <tr>
                    <th className="p-1 font-medium">{t("alarms.position")}</th>
                    <th className="p-1 text-right font-medium">{t("alarms.firstBreak")}</th>
                    <th className="p-1 text-right font-medium">{t("alarms.min")}</th>
                    <th className="p-1 text-right font-medium">{t("alarms.minMonth")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.alarms.breaks.map((b) => (
                    <tr key={b.position} className="border-t" data-testid={`break-${b.position}`}>
                      <td className="p-1 font-medium">
                        {b.position}
                        {pendingInventory.has(b.position) && (
                          <span className="text-muted-foreground ml-1 text-xs font-normal">
                            ({t("alarms.pending")})
                          </span>
                        )}
                      </td>
                      <td className="p-1 text-right">{f.month(b.firstBreakMonth)}</td>
                      <td className="p-1 text-right font-semibold text-red-700 dark:text-red-400">
                        {f.n(b.minStock, 3)}
                      </td>
                      <td className="p-1 text-right">{f.month(b.minMonth)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <Link href="/rfc" className="text-brand-text mt-3 inline-block text-xs hover:underline">
              {t("alarms.toRfc")} →
            </Link>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title={t("charts.salesPurchases")}
          description={t("charts.year", { year: yr })}
          tableLabel={tableLabel}
          table={{
            head: [t("month"), t("series.sales"), t("series.purchases")],
            rows: salesPurchases.map((x) => [x.label, f.n(x.salesT, 1), f.n(x.purchasesT, 1)]),
          }}
        >
          <MonthlyBars
            data={salesPurchases}
            unit="t"
            series={[
              { key: "salesT", name: t("series.sales") },
              { key: "purchasesT", name: t("series.purchases") },
            ]}
          />
        </ChartCard>

        <ChartCard
          title={t("charts.topCustomers")}
          tableLabel={tableLabel}
          table={{ head: [t("customer"), "k€"], rows: top.map((x) => [x.name, f.n(x.value, 0)]) }}
        >
          <RankedBars data={top} unit="k€" />
        </ChartCard>

        <ChartCard
          title={t("charts.quota")}
          description={
            d.quota.annualQuota === null
              ? t("charts.noQuota", { year: yr })
              : t("charts.year", { year: yr })
          }
          tableLabel={tableLabel}
          table={{
            head: [t("month"), t("series.actual"), t("series.planned")],
            rows: quotaSeries.map((x) => [x.label, f.n(x.actual, 0), f.n(x.planned, 0)]),
          }}
        >
          <MonthlyLines
            data={quotaSeries}
            unit="tCO2eq"
            series={[
              { key: "actual", name: t("series.actual") },
              { key: "planned", name: t("series.planned") },
            ]}
            reference={
              d.quota.annualQuota === null
                ? undefined
                : { y: d.quota.annualQuota, label: t("series.annualQuota") }
            }
          />
        </ChartCard>

        <ChartCard
          title={t("charts.margin")}
          description={t("charts.year", { year: yr })}
          tableLabel={tableLabel}
          table={{ head: [t("month"), "k€"], rows: margin.map((x) => [x.label, f.n(x.kEur, 0)]) }}
        >
          <MonthlyBars data={margin} unit="k€" series={[{ key: "kEur", name: t("kpi.margin") }]} />
        </ChartCard>

        <div className="lg:col-span-2">
          <ChartCard
            title={t("charts.stock")}
            description={t("charts.stockHint")}
            tableLabel={tableLabel}
            table={{
              head: [t("month"), ...stockSeries.map((s) => s.name)],
              rows: stockData.map((x) => [
                String(x.label),
                ...stockSeries.map((s) => f.n(x[s.key] as number | null, 2)),
              ]),
            }}
          >
            <MonthlyLines
              data={stockData}
              unit="t"
              series={stockSeries}
              reference={{ y: 0, label: "0" }}
            />
          </ChartCard>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("alarms.grid")}</CardTitle>
        </CardHeader>
        <CardContent tabIndex={0} className="overflow-x-auto">
          <table className="w-full text-xs" data-testid="alarm-grid">
            <thead className="bg-muted">
              <tr>
                <th className="p-1.5 text-left font-medium">{t("alarms.position")}</th>
                {r.rfc.months.map((m) => (
                  <th key={m} className="p-1.5 text-right font-medium">
                    {f.month(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.alarms.grid.map((row) => (
                <tr key={row.position} className="border-t">
                  <td className="p-1.5 whitespace-nowrap">{row.position}</td>
                  {row.closing.map((v, i) => (
                    <td
                      key={i}
                      className={`p-1.5 text-right tabular-nums ${isNegative(v) ? "bg-red-500/10 font-semibold text-red-700 dark:text-red-400" : v === 0 ? "text-muted-foreground" : ""}`}
                    >
                      {v === null ? "·" : f.n(v, 3)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("tables.quota", { year: yr })}</CardTitle>
          </CardHeader>
          <CardContent tabIndex={0} className="overflow-x-auto">
            <table className="w-full text-xs" data-testid="quota-table">
              <thead className="bg-muted">
                <tr>
                  <th className="p-1.5 text-left font-medium">{t("month")}</th>
                  <th className="p-1.5 text-right font-medium">{t("tables.actual")}</th>
                  <th className="p-1.5 text-right font-medium">{t("tables.forecast")}</th>
                  <th className="p-1.5 text-right font-medium">{t("tables.cumulative")}</th>
                  <th className="p-1.5 text-right font-medium">{t("tables.remaining")}</th>
                  <th className="p-1.5 text-right font-medium">{t("tables.used")}</th>
                </tr>
              </thead>
              <tbody>
                {d.quota.months.map((m) => (
                  <tr key={m.month} className="border-t tabular-nums">
                    <td className="p-1.5">{monthLabel(m.month)}</td>
                    <td className="p-1.5 text-right">{f.n(m.actual, 0)}</td>
                    <td className="p-1.5 text-right">{f.n(m.planned, 0)}</td>
                    <td className="p-1.5 text-right">{f.n(m.cumulative, 0)}</td>
                    <td className="p-1.5 text-right">
                      {m.remaining === null ? "" : f.n(m.remaining, 0)}
                    </td>
                    <td className="p-1.5 text-right">
                      {m.pctUsed === null ? "" : f.pct(m.pctUsed)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t font-semibold tabular-nums">
                  <td className="p-1.5">{t("tables.total")}</td>
                  <td className="p-1.5 text-right">
                    {f.n(
                      d.quota.months.reduce((a, m) => a + m.actual, 0),
                      0,
                    )}
                  </td>
                  <td className="p-1.5 text-right">{f.n(d.quota.totalPlanned, 0)}</td>
                  <td className="p-1.5 text-right" />
                  <td className="p-1.5 text-right">
                    {d.quota.remaining === null ? "" : f.n(d.quota.remaining, 0)}
                  </td>
                  <td className="p-1.5 text-right">
                    {d.quota.pctUsed === null ? "" : f.pct(d.quota.pctUsed)}
                  </td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("tables.sales", { year: yr })}</CardTitle>
          </CardHeader>
          <CardContent tabIndex={0} className="overflow-x-auto">
            <table className="w-full text-xs" data-testid="sales-table">
              <thead className="bg-muted">
                <tr>
                  <th className="p-1.5 text-left font-medium">{t("month")}</th>
                  <th className="p-1.5 text-right font-medium">{t("tables.countedT")}</th>
                  <th className="p-1.5 text-right font-medium">{t("tables.countedKEur")}</th>
                  <th className="p-1.5 text-right font-medium">{t("tables.marginKEur")}</th>
                </tr>
              </thead>
              <tbody>
                {d.salesTable.map((m) => (
                  <tr key={m.month} className="border-t tabular-nums">
                    <td className="p-1.5">{monthLabel(m.month)}</td>
                    <td className="p-1.5 text-right">{f.n(m.countedT, 1)}</td>
                    <td className="p-1.5 text-right">{f.n(m.countedKEur, 0)}</td>
                    <td className="p-1.5 text-right">{f.n(m.marginKEur, 0)}</td>
                  </tr>
                ))}
                <tr className="border-t font-semibold tabular-nums">
                  <td className="p-1.5">{t("tables.total")}</td>
                  <td className="p-1.5 text-right">
                    {f.n(
                      d.salesTable.reduce((a, m) => a + m.countedT, 0),
                      1,
                    )}
                  </td>
                  <td className="p-1.5 text-right">
                    {f.n(
                      d.salesTable.reduce((a, m) => a + m.countedKEur, 0),
                      0,
                    )}
                  </td>
                  <td className="p-1.5 text-right">
                    {f.n(
                      d.salesTable.reduce((a, m) => a + m.marginKEur, 0),
                      0,
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
