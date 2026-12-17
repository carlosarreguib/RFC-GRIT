import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { formatDate, formatNumber, type GridLocale } from "@/components/grid/parsers";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";
import { loadQuotes } from "@/lib/data/quotes";
import { pageTitle } from "@/lib/page-title";
import { canEditQuotes } from "@/lib/permissions";

export const generateMetadata = () => pageTitle("quotes.tabs.offers");

const linkCls =
  "border-input bg-background hover:bg-muted inline-flex h-7 items-center rounded-md border px-2 text-xs font-medium";

export default async function QuoteOffersPage() {
  const user = await requireUser({ allowQuoteOnly: true });
  const t = await getTranslations("quotes.offers");
  const locale = (await getLocale()) as GridLocale;
  const quotes = await loadQuotes({ viewer: user });
  const n = (v: number, d?: number) => formatNumber(v, locale, d);

  return (
    <Card>
      <CardContent className="overflow-x-auto">
        {quotes.length === 0 ? (
          <p className="text-muted-foreground py-6 text-center text-sm">{t("empty")}</p>
        ) : (
          <table className="w-full min-w-[960px] text-sm" data-testid="quote-offers">
            <thead>
              <tr className="text-muted-foreground border-b text-left text-xs">
                <th className="px-2 py-2">{t("number")}</th>
                <th className="px-2 py-2">{t("created")}</th>
                <th className="px-2 py-2">{t("customer")}</th>
                <th className="px-2 py-2">{t("expectedDate")}</th>
                <th className="px-2 py-2 text-right">{t("lines")}</th>
                <th className="px-2 py-2 text-right">{t("qty")}</th>
                <th className="px-2 py-2 text-right">{t("amount")}</th>
                <th className="px-2 py-2">{t("author")}</th>
                <th className="px-2 py-2">{t("sales")}</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {quotes.map((q) => {
                const qty = q.lines.reduce((a, l) => a + l.qty, 0);
                // what the sales record: gas + EU fee when charged (the IGF is a tax)
                const amount = q.lines.reduce(
                  (a, l) => a + l.qty * (l.gasPrice + (l.chargeFee ? l.feeKg : 0)),
                  0,
                );
                const statuses = new Map<string, number>();
                for (const l of q.lines) {
                  const s = l.saleId ? (l.saleStatus ?? "?") : t("saleDeleted");
                  statuses.set(s, (statuses.get(s) ?? 0) + 1);
                }
                return (
                  <tr
                    key={q.id}
                    className="border-b align-middle"
                    data-testid={`offer-${q.number}`}
                  >
                    <td className="px-2 py-2 font-medium whitespace-nowrap">{q.number}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {formatDate(q.createdAt.slice(0, 10), locale)}
                    </td>
                    <td className="px-2 py-2">{q.company}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {formatDate(q.expectedDate, locale)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{q.lines.length}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{n(qty, 0)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{n(amount, 0)}</td>
                    <td className="px-2 py-2">{q.createdBy ?? "—"}</td>
                    <td className="px-2 py-2">
                      <span className="flex flex-wrap gap-1">
                        {[...statuses].map(([s, count]) => (
                          <Badge key={s} variant="outline">
                            {count > 1 ? `${s} ×${count}` : s}
                          </Badge>
                        ))}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <span className="flex justify-end gap-1">
                        <a
                          className={linkCls}
                          href={`/api/export/quote?id=${q.id}&format=pdf`}
                          download
                        >
                          {t("pdf")}
                        </a>
                        <a
                          className={linkCls}
                          href={`/api/export/quote?id=${q.id}&format=xlsx`}
                          download
                        >
                          {t("excel")}
                        </a>
                        {canEditQuotes(user.role) && (
                          <Link
                            className={linkCls}
                            href={`/quotes?from=${q.id}`}
                            title={t("duplicateTitle", { number: q.number })}
                          >
                            {t("duplicate")}
                          </Link>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
