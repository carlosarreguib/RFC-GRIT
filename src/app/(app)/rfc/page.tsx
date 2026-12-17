import { pageTitle } from "@/lib/page-title";
import { getLocale, getTranslations } from "next-intl/server";
import type { MonthFlow, RfcRow } from "@/engine";
import { StatusBadge } from "@/components/view/status-badge";
import { ExportLinks } from "@/components/view/export-links";
import { requireUser } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { isNegative, makeFmt, type Fmt } from "@/lib/view/format";
import type { GridLocale } from "@/components/grid/parsers";
import { CurrentMonthControl } from "./current-month-control";

const th = "p-1.5 text-right font-medium whitespace-nowrap";
const stickyFirst = "sticky left-0 z-10 bg-background";

function Num({ v, f, d = 3 }: { v: number | null | undefined; f: Fmt; d?: number }) {
  if (v === null || v === undefined) return <span className="text-muted-foreground">·</span>;
  return (
    <span
      className={
        isNegative(v)
          ? "font-semibold text-red-700 dark:text-red-400"
          : v === 0
            ? "text-muted-foreground"
            : ""
      }
    >
      {f.n(v, d)}
    </span>
  );
}

export const generateMetadata = () => pageTitle("nav.rfc");

export default async function RfcPage() {
  const user = await requireUser();
  const locale = (await getLocale()) as GridLocale;
  const t = await getTranslations("rfc");
  const f = makeFmt(locale);
  const r = await getEngineResult();
  const { rfc } = r;
  const months = rfc.months;
  const simulated = !!r.input.settings.currentMonthOverride;
  const positions = rfc.rows.filter((x) => !x.def.isTotal);

  const statusLabel = (s: MonthFlow["status"]) => t(`statuses.${s}` as never);
  const flowRows: Array<[string, (m: MonthFlow) => number | null, number?]> = [
    ["opening", (m) => m.opening],
    ["purchasesConfirmed", (m) => m.purchasesConfirmed],
    ["purchasesForecast", (m) => m.purchasesForecast],
    ["adjustmentsIn", (m) => m.adjustmentsIn],
    ["salesConfirmed", (m) => m.salesConfirmed],
    ["salesForecast", (m) => m.salesForecast],
    ["adjustmentsOut", (m) => m.adjustmentsOut],
    ["reclaimedSales", (m) => m.reclaimedSales],
    ["closing", (m) => m.closing],
  ];

  const summaryCells = (row: RfcRow) => (
    <>
      <td className="p-1.5 text-right whitespace-nowrap">
        {row.summary.firstBreakMonth ? (
          f.month(row.summary.firstBreakMonth)
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="p-1.5 text-right">
        <Num v={row.summary.minStock} f={f} />
      </td>
      <td className="p-1.5 text-right whitespace-nowrap">
        {row.summary.minMonth ? f.month(row.summary.minMonth) : ""}
      </td>
    </>
  );

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <ExportLinks kind="rfc" params={{}} />
      </div>
      <CurrentMonthControl
        currentMonth={r.currentMonth}
        simulated={simulated}
        label={f.month(r.currentMonth)}
        canEdit={user.role === "admin"}
      />

      <div>
        <h2 className="mb-2 text-lg font-semibold">{t("stockSummary")}</h2>
        <div tabIndex={0} className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm" data-testid="rfc-stock-summary">
            <thead className="bg-muted text-xs">
              <tr>
                <th className={`${stickyFirst} bg-muted p-1.5 text-left font-medium`}>
                  {t("position")}
                </th>
                {months.map((m) => (
                  <th key={m} className={th}>
                    {f.month(m)}
                  </th>
                ))}
                <th className={th}>{t("firstBreak")}</th>
                <th className={th}>{t("minStock")}</th>
                <th className={th}>{t("minMonth")}</th>
              </tr>
            </thead>
            <tbody>
              {rfc.rows.map((row) => (
                <tr
                  key={row.def.key}
                  className={`border-t ${row.def.isTotal ? "bg-muted/40 font-medium" : ""}`}
                >
                  <td
                    className={`${stickyFirst} p-1.5 whitespace-nowrap ${row.def.isTotal ? "bg-muted font-medium" : ""}`}
                  >
                    {row.def.key}
                  </td>
                  {row.months.map((m) => (
                    <td key={m.monthKey} className="p-1.5 text-right">
                      <Num v={m.closing} f={f} />
                    </td>
                  ))}
                  {summaryCells(row)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">{t("stockHint")}</p>
      </div>

      <div>
        <h2 className="mb-2 text-lg font-semibold">{t("wacSummary")}</h2>
        <div tabIndex={0} className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm" data-testid="rfc-wac-summary">
            <thead className="bg-muted text-xs">
              <tr>
                <th className={`${stickyFirst} bg-muted p-1.5 text-left font-medium`}>
                  {t("position")}
                </th>
                {months.map((m) => (
                  <th key={m} className={th}>
                    {f.month(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {positions.map((row) => (
                <tr key={row.def.key} className="border-t">
                  <td className={`${stickyFirst} p-1.5 whitespace-nowrap`}>{row.def.key}</td>
                  {row.months.map((m) => (
                    <td key={m.monthKey} className="p-1.5 text-right">
                      <Num v={m.wac} f={f} d={2} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-lg font-semibold">{t("detail")}</h2>
        <div className="flex flex-col gap-2">
          {positions.map((row) => {
            const hasBreak = row.summary.firstBreakMonth !== null;
            return (
              <details
                key={row.def.key}
                className="rounded-md border"
                open={hasBreak}
                data-testid={`rfc-detail-${row.def.key}`}
              >
                <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-3 py-2 text-sm font-medium">
                  {row.def.key}
                  {hasBreak && (
                    <StatusBadge
                      status="BREAK"
                      label={`${t("statuses.BREAK")} ${f.month(row.summary.firstBreakMonth!)}`}
                    />
                  )}
                  {row.openingPendingInventory && (
                    <StatusBadge
                      status="Pending opening stock"
                      label={t("statuses.Pending opening stock")}
                    />
                  )}
                </summary>
                <div tabIndex={0} className="overflow-x-auto border-t">
                  <table className="w-full text-sm">
                    <thead className="bg-muted text-xs">
                      <tr>
                        <th className={`${stickyFirst} bg-muted p-1.5 text-left font-medium`}>
                          {t("unitT")}
                        </th>
                        {months.map((m) => (
                          <th key={m} className={th}>
                            {f.month(m)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {flowRows.map(([key, get]) => (
                        <tr
                          key={key}
                          className={`border-t ${key === "closing" ? "font-medium" : ""}`}
                        >
                          <td className={`${stickyFirst} p-1.5 whitespace-nowrap`}>
                            {t(`rows.${key}` as never)}
                          </td>
                          {row.months.map((m) => (
                            <td key={m.monthKey} className="p-1.5 text-right">
                              <Num v={get(m)} f={f} />
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr className="border-t">
                        <td className={`${stickyFirst} p-1.5 whitespace-nowrap`}>
                          {t("rows.wac")}
                        </td>
                        {row.months.map((m) => (
                          <td key={m.monthKey} className="p-1.5 text-right">
                            <Num v={m.wac} f={f} d={2} />
                          </td>
                        ))}
                      </tr>
                      <tr className="border-t">
                        <td className={`${stickyFirst} p-1.5 whitespace-nowrap`}>
                          {t("rows.stockValue")}
                        </td>
                        {row.months.map((m) => (
                          <td key={m.monthKey} className="p-1.5 text-right">
                            <Num v={m.stockValue} f={f} d={0} />
                          </td>
                        ))}
                      </tr>
                      <tr className="border-t">
                        <td className={`${stickyFirst} p-1.5 whitespace-nowrap`}>
                          {t("rows.status")}
                        </td>
                        {row.months.map((m) => (
                          <td key={m.monthKey} className="p-1.5 text-right text-xs">
                            <StatusBadge status={m.status} label={statusLabel(m.status)} compact />
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
        </div>
      </div>
    </section>
  );
}
