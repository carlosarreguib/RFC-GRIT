"use client";

import { useTranslations } from "next-intl";
import { EditableTable, type FieldDef } from "@/components/editable-table";
import { deleteCompany, saveCompany } from "./actions";

export interface CompanyRow {
  id: string;
  name: string;
  role: "Customer" | "Supplier" | "Both" | null;
  market: string | null;
  country: string | null;
}

export function CompaniesTable({
  rows,
  markets,
  canEdit,
}: {
  rows: CompanyRow[];
  markets: Array<{ name: string; channel: "Integration" | "Distribution" }>;
  canEdit: boolean;
}) {
  const t = useTranslations("companies");
  const fields: FieldDef<CompanyRow>[] = [
    { key: "name", label: t("name"), kind: "text" },
    {
      key: "role",
      label: t("role"),
      kind: "select",
      nullable: true,
      width: "10rem",
      options: (["Customer", "Supplier", "Both"] as const).map((r) => ({
        value: r,
        label: t(`roles.${r}`),
      })),
    },
    {
      key: "market",
      label: t("market"),
      kind: "select",
      nullable: true,
      width: "9rem",
      options: markets.map((m) => ({ value: m.name, label: m.name })),
    },
    { key: "country", label: t("country"), kind: "text", width: "10rem" },
  ];
  return (
    <EditableTable<CompanyRow>
      testId="companies-table"
      rows={rows}
      fields={fields}
      canEdit={canEdit}
      searchKeys={["name", "role", "market", "country"]}
      extra={[
        {
          header: t("channel"),
          render: (row) => {
            const channel = markets.find((m) => m.name === row.market)?.channel;
            return channel ? t(`channels.${channel}`) : "";
          },
        },
      ]}
      newRow={() => ({ id: "new", name: "", role: "Customer", market: null, country: null })}
      onSave={(row, isNew) => saveCompany(row, isNew)}
      onDelete={(row) => deleteCompany(row.id)}
    />
  );
}
