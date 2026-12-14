"use client";

import { useTranslations } from "next-intl";
import { EditableTable, type FieldDef } from "@/components/editable-table";
import { deleteCompany, saveCompany } from "./actions";

export interface CompanyRow {
  id: string;
  name: string;
  role: "Customer" | "Supplier" | "Both" | null;
  market: string | null;
}

export function CompaniesTable({
  rows,
  markets,
  canEdit,
}: {
  rows: CompanyRow[];
  markets: string[];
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
      options: markets.map((m) => ({ value: m, label: m })),
    },
  ];
  return (
    <EditableTable<CompanyRow>
      testId="companies-table"
      rows={rows}
      fields={fields}
      canEdit={canEdit}
      searchKeys={["name", "role", "market"]}
      newRow={() => ({ id: "new", name: "", role: "Customer", market: null })}
      onSave={(row, isNew) => saveCompany(row, isNew)}
      onDelete={(row) => deleteCompany(row.id)}
    />
  );
}
