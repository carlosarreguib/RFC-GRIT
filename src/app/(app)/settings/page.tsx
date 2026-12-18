import { pageTitle } from "@/lib/page-title";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { canEditMasterData } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { SettingsSections, type SettingsData } from "./settings-sections";

export const generateMetadata = () => pageTitle("nav.settings");

export default async function SettingsPage() {
  const user = await requireUser();
  const t = await getTranslations();
  const supabase = await createClient();
  const [settings, quotas, statuses, markets, reps, incoterms, formats] = await Promise.all([
    supabase.from("settings").select("*").eq("id", 1).single(),
    supabase.from("quotas").select("year, quota_tco2eq").order("year"),
    supabase.from("statuses").select("name, basis, probability"),
    supabase.from("markets").select("name, channel").order("name"),
    supabase.from("reps").select("id, code, name, active").order("code"),
    supabase.from("incoterms").select("code").order("code"),
    supabase
      .from("packaging_formats")
      .select("code, label_es, label_en, deposit_eur, active, sort")
      .order("sort"),
  ]);
  const order = [
    "Request",
    "Quotation",
    "Agreement",
    "Forecast",
    "Purchase Order",
    "Delivered",
    "Lost",
  ];
  const data: SettingsData = {
    settings: {
      id: "1",
      openingDate: settings.data?.opening_date ?? null,
      currentMonthOverride: settings.data?.current_month_override ?? null,
      pipelineThreshold: settings.data?.pipeline_threshold ?? null,
      quotaFeePerTonne: settings.data?.quota_fee_eur_per_t ?? 3,
    },
    offerSettings: {
      id: "1",
      igfPerTonne: settings.data?.igf_eur_per_t ?? 15,
      freightEur: settings.data?.freight_eur ?? 30,
      freightFreeFromKg: settings.data?.freight_free_from_kg ?? 100,
    },
    terms: { es: settings.data?.sale_terms_es ?? "", en: settings.data?.sale_terms_en ?? "" },
    quotas: (quotas.data ?? []).map((q) => ({
      id: String(q.year),
      year: q.year,
      quota: q.quota_tco2eq,
    })),
    statuses: [...(statuses.data ?? [])]
      .sort(
        (a, b) =>
          ((order.indexOf(a.name) + 100) % 100) - ((order.indexOf(b.name) + 100) % 100) ||
          a.name.localeCompare(b.name),
      )
      .map((s) => ({ id: s.name, ...s })),
    markets: (markets.data ?? []).map((m) => ({ id: m.name, ...m })),
    reps: reps.data ?? [],
    incoterms: (incoterms.data ?? []).map((i) => ({ id: i.code, code: i.code })),
    formats: (formats.data ?? []).map((f) => ({
      id: f.code,
      code: f.code,
      labelEs: f.label_es,
      labelEn: f.label_en,
      depositEur: f.deposit_eur,
      active: f.active,
      sort: f.sort,
    })),
  };
  return (
    <section className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">{t("nav.settings")}</h1>
          {user.role === "admin" && (
            <a
              href="/api/export/all?format=xlsx"
              download
              data-testid="export-all"
              className="border-input bg-background hover:bg-muted inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium"
            >
              {t("export.fullExport")}
            </a>
          )}
        </div>
        {!canEditMasterData(user.role) && (
          <p className="text-muted-foreground text-sm">{t("settings.readOnly")}</p>
        )}
      </div>
      <SettingsSections data={data} canEdit={canEditMasterData(user.role)} />
    </section>
  );
}
