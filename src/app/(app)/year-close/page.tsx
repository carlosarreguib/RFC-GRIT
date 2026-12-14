import { pageTitle } from "@/lib/page-title";
import { getTranslations } from "next-intl/server";
import { closeProposal, closeReview } from "@/engine";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser, userWithRole } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { createClient } from "@/lib/supabase/server";
import { UndoButton } from "./undo-button";
import { YearCloseWizard } from "./year-close-wizard";

export const generateMetadata = () => pageTitle("nav.yearClose");

export default async function YearClosePage() {
  await requireUser();
  const t = await getTranslations("yearClose");
  if (!(await userWithRole(["admin"]))) {
    const c = await getTranslations("common");
    return (
      <section>
        <h1 className="text-2xl font-semibold">{c("noAccess")}</h1>
        <p className="text-muted-foreground mt-2">{c("noAccessBody")}</p>
      </section>
    );
  }

  const supabase = await createClient();
  const [result, closesRes] = await Promise.all([
    getEngineResult(),
    supabase
      .from("year_closes")
      .select("id, year, opening_date_before, opening_date_after, created_at, undone_at")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const proposal = closeProposal(result);
  const review = closeReview(result, proposal.newOpeningDate);
  const closes = closesRes.data ?? [];

  // the latest close can be undone while nothing has been entered in the new year since
  const latest = closes.find((c) => !c.undone_at);
  let undoId: string | null = null;
  if (latest && latest.opening_date_after === proposal.openingDate) {
    const [p, s] = await Promise.all([
      supabase
        .from("purchases")
        .select("id", { count: "exact", head: true })
        .gte("delivery_date", latest.opening_date_after)
        .gt("created_at", latest.created_at)
        .neq("source", "Year close"),
      supabase
        .from("sales")
        .select("id", { count: "exact", head: true })
        .gte("date", latest.opening_date_after)
        .gt("created_at", latest.created_at),
    ]);
    if ((p.count ?? 0) === 0 && (s.count ?? 0) === 0) undoId = latest.id;
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">
          {t("subtitle", { year: proposal.year, newYear: proposal.newYear })}
        </p>
      </div>

      {undoId && latest && (
        <Card>
          <CardHeader>
            <CardTitle>{t("undo.heading", { year: latest.year })}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <p>{t("undo.help", { date: latest.opening_date_after })}</p>
            <UndoButton id={undoId} year={latest.year} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          <YearCloseWizard
            proposal={proposal}
            review={review}
            quotaNewYear={result.input.settings.quotas[proposal.newYear] ?? null}
          />
        </CardContent>
      </Card>

      {closes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t("history")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-1 text-sm" data-testid="close-history">
              {closes.map((c) => (
                <li key={c.id}>
                  {t("historyRow", {
                    year: c.year,
                    date: c.opening_date_after,
                    when: c.created_at.slice(0, 10),
                  })}
                  {c.undone_at ? ` · ${t("undone")}` : ""}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
