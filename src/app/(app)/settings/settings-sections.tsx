"use client";

import { useTranslations } from "next-intl";
import { EditableTable, type FieldDef } from "@/components/editable-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  deleteIncoterm,
  deleteMarket,
  deleteFormat,
  deleteStatus,
  saveFormat,
  saveIncoterm,
  saveMarket,
  saveQuota,
  saveRep,
  saveOfferSettings,
  saveSettings,
  saveStatus,
} from "./actions";

interface SettingsRow {
  id: string;
  openingDate: string | null;
  currentMonthOverride: string | null;
  pipelineThreshold: number | null;
  quotaFeePerTonne: number;
}
interface OfferSettingsRow {
  id: string;
  igfPerTonne: number;
  freightEur: number;
  freightFreeFromKg: number;
}
interface QuotaRow {
  id: string;
  year: number;
  quota: number | null;
}
interface StatusRow {
  id: string;
  name: string;
  basis: "Pipeline" | "Forecast" | "Confirmed" | "Lost";
  probability: number;
}
interface MarketRow {
  id: string;
  name: string;
  channel: "Integration" | "Distribution";
}
interface RepRow {
  id: string;
  code: string;
  name: string | null;
  active: boolean;
}
interface IncotermRow {
  id: string;
  code: string;
}
interface FormatRow {
  id: string;
  code: string;
  labelEs: string;
  labelEn: string;
  depositEur: number;
  active: boolean;
  sort: number;
}

export interface SettingsData {
  settings: SettingsRow;
  offerSettings: OfferSettingsRow;
  quotas: QuotaRow[];
  statuses: StatusRow[];
  markets: MarketRow[];
  reps: RepRow[];
  incoterms: IncotermRow[];
  formats: FormatRow[];
}

function Section({
  title,
  hint,
  wide,
  children,
}: {
  title: string;
  hint?: string;
  /** spans both columns on wide screens */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card className={wide ? "xl:col-span-2" : undefined}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {hint && <CardDescription>{hint}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function SettingsSections({ data, canEdit }: { data: SettingsData; canEdit: boolean }) {
  const t = useTranslations("settings");

  const settingsFields: FieldDef<SettingsRow>[] = [
    { key: "openingDate", label: t("openingDate"), kind: "date" },
    { key: "currentMonthOverride", label: t("override"), kind: "date" },
    { key: "pipelineThreshold", label: t("threshold"), kind: "percent", step: "1" },
    { key: "quotaFeePerTonne", label: t("quotaFee"), kind: "number", step: "any" },
  ];
  const offerFields: FieldDef<OfferSettingsRow>[] = [
    { key: "igfPerTonne", label: t("igfRate"), kind: "number", step: "any" },
    { key: "freightEur", label: t("freight"), kind: "number", step: "any" },
    { key: "freightFreeFromKg", label: t("freightFreeFrom"), kind: "number", step: "any" },
  ];
  const quotaFields: FieldDef<QuotaRow>[] = [
    {
      key: "year",
      label: t("year"),
      kind: "text",
      readOnly: () => true,
      width: "6rem",
      display: (r) => <span className="font-medium">{r.year}</span>,
    },
    { key: "quota", label: t("quota"), kind: "number", step: "any" },
  ];
  const statusFields: FieldDef<StatusRow>[] = [
    { key: "name", label: t("status"), kind: "text", readOnly: (_r, isNew) => !isNew },
    {
      key: "basis",
      label: t("basis"),
      kind: "select",
      width: "10rem",
      options: ["Pipeline", "Forecast", "Confirmed", "Lost"].map((b) => ({ value: b, label: b })),
    },
    { key: "probability", label: t("probability"), kind: "percent", step: "1", width: "9rem" },
  ];
  const marketFields: FieldDef<MarketRow>[] = [
    { key: "name", label: t("market"), kind: "text", readOnly: (_r, isNew) => !isNew },
    {
      key: "channel",
      label: t("channel"),
      kind: "select",
      width: "12rem",
      options: ["Integration", "Distribution"].map((c) => ({ value: c, label: c })),
    },
  ];
  const repFields: FieldDef<RepRow>[] = [
    { key: "code", label: t("code"), kind: "text", width: "8rem" },
    { key: "name", label: t("repName"), kind: "text" },
    { key: "active", label: t("active"), kind: "checkbox", width: "6rem" },
  ];
  const formatFields: FieldDef<FormatRow>[] = [
    {
      key: "code",
      label: t("code"),
      kind: "text",
      width: "8rem",
      readOnly: (_r, isNew) => !isNew,
    },
    { key: "labelEs", label: t("formatEs"), kind: "text" },
    { key: "labelEn", label: t("formatEn"), kind: "text" },
    { key: "depositEur", label: t("deposit"), kind: "number", step: "any", width: "8rem" },
    { key: "sort", label: t("sort"), kind: "number", step: "1", width: "6rem" },
    { key: "active", label: t("active"), kind: "checkbox", width: "6rem" },
  ];
  const incotermFields: FieldDef<IncotermRow>[] = [
    { key: "code", label: t("incoterm"), kind: "text", readOnly: (_r, isNew) => !isNew },
  ];

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Section title={t("parameters")} hint={t("parametersHint")} wide>
        <EditableTable<SettingsRow>
          testId="settings-params"
          rows={[data.settings]}
          fields={settingsFields}
          canEdit={canEdit}
          onSave={(r) =>
            saveSettings({
              openingDate: r.openingDate,
              currentMonthOverride: r.currentMonthOverride,
              pipelineThreshold: r.pipelineThreshold,
              quotaFeePerTonne: r.quotaFeePerTonne,
            })
          }
        />
      </Section>
      <Section title={t("offers")} hint={t("offersHint")} wide>
        <EditableTable<OfferSettingsRow>
          testId="settings-offers"
          rows={[data.offerSettings]}
          fields={offerFields}
          canEdit={canEdit}
          onSave={(r) =>
            saveOfferSettings({
              igfPerTonne: r.igfPerTonne,
              freightEur: r.freightEur,
              freightFreeFromKg: r.freightFreeFromKg,
            })
          }
        />
      </Section>
      <Section title={t("quotas")} hint={t("quotasHint")}>
        <EditableTable<QuotaRow>
          testId="settings-quotas"
          rows={data.quotas}
          fields={quotaFields}
          canEdit={canEdit}
          onSave={(r) => saveQuota({ year: r.year, quota: r.quota })}
        />
      </Section>
      <Section title={t("statuses")} hint={t("statusesHint")}>
        <EditableTable<StatusRow>
          testId="settings-statuses"
          rows={data.statuses}
          fields={statusFields}
          canEdit={canEdit}
          newRow={() => ({ id: "new", name: "", basis: "Pipeline", probability: 0.5 })}
          onSave={(r, isNew) => saveStatus(r, isNew)}
          onDelete={(r) => deleteStatus(r.name)}
        />
      </Section>
      <Section title={t("markets")} hint={t("marketsHint")}>
        <EditableTable<MarketRow>
          testId="settings-markets"
          rows={data.markets}
          fields={marketFields}
          canEdit={canEdit}
          newRow={() => ({ id: "new", name: "", channel: "Distribution" })}
          onSave={(r, isNew) => saveMarket(r, isNew)}
          onDelete={(r) => deleteMarket(r.name)}
        />
      </Section>
      <Section title={t("reps")} hint={t("repsHint")}>
        <EditableTable<RepRow>
          testId="settings-reps"
          rows={data.reps}
          fields={repFields}
          canEdit={canEdit}
          newRow={() => ({ id: "new", code: "", name: null, active: true })}
          onSave={(r, isNew) => saveRep(r, isNew)}
        />
      </Section>
      <Section title={t("incoterms")}>
        <EditableTable<IncotermRow>
          testId="settings-incoterms"
          rows={data.incoterms}
          fields={incotermFields}
          canEdit={canEdit}
          newRow={() => ({ id: "new", code: "" })}
          onSave={(r) => saveIncoterm({ code: r.code })}
          onDelete={(r) => deleteIncoterm(r.code)}
        />
      </Section>
      <Section title={t("formats")} hint={t("formatsHint")}>
        <EditableTable<FormatRow>
          testId="settings-formats"
          rows={data.formats}
          fields={formatFields}
          canEdit={canEdit}
          newRow={() => ({
            id: "new",
            code: "",
            labelEs: "",
            labelEn: "",
            depositEur: 0,
            active: true,
            sort: (data.formats.at(-1)?.sort ?? 0) + 1,
          })}
          onSave={(r, isNew) => saveFormat(r, isNew)}
          onDelete={(r) => deleteFormat(r.code)}
        />
      </Section>
    </div>
  );
}
