"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { EditableTable, type FieldDef } from "@/components/editable-table";
import { formatNumber, type GridLocale } from "@/components/grid/parsers";
import { deleteProduct, saveProduct } from "./actions";

export interface ProductRow {
  id: string;
  name: string;
  tradeName: string | null;
  safetyClass: string | null;
  category: "HFC" | "HFO" | "HC" | "Others";
  isStock: boolean;
  splitEuCn: boolean;
  defaultEuPct: number | null;
  gwp: number | null;
  stdCost: number | null;
  stockOrder: number | null;
  aerosolGradeId: string | null;
  // calculated by the engine (read-only)
  costRef: number | null;
  nonStockCost: number | null;
  recipeTotal: number;
  /** IGF €/kg: GWP × rate / 1000 when GWP ≥ 150, at most 100 €/kg (DOMAIN_RULES §12) */
  igf: number;
}

export function ProductsTable({ rows, canEdit }: { rows: ProductRow[]; canEdit: boolean }) {
  const t = useTranslations("products");
  const locale = useLocale() as GridLocale;
  const fields: FieldDef<ProductRow>[] = [
    { key: "name", label: t("name"), kind: "text", width: "9.5rem" },
    { key: "tradeName", label: t("tradeName"), kind: "text", width: "9.5rem" },
    {
      key: "safetyClass",
      label: t("safetyClass"),
      kind: "select",
      nullable: true,
      width: "6rem",
      options: ["A1", "A2L", "A2", "A3"].map((c) => ({ value: c, label: c })),
    },
    {
      key: "category",
      label: t("category"),
      kind: "select",
      width: "7rem",
      options: ["HFC", "HFO", "HC", "Others"].map((c) => ({ value: c, label: c })),
    },
    { key: "isStock", label: t("stock"), kind: "checkbox", width: "3.5rem" },
    { key: "stockOrder", label: t("stockOrder"), kind: "number", step: "1", width: "4.5rem" },
    { key: "splitEuCn", label: t("split"), kind: "checkbox", width: "3.5rem" },
    { key: "defaultEuPct", label: t("defaultEu"), kind: "percent", step: "1", width: "5rem" },
    { key: "gwp", label: t("gwp"), kind: "number", width: "5.5rem" },
    { key: "stdCost", label: t("stdCost"), kind: "number", width: "5.5rem" },
    {
      key: "aerosolGradeId",
      label: t("aerosolGrade"),
      kind: "select",
      nullable: true,
      width: "8rem",
      options: rows.map((r) => ({ value: r.id, label: r.name })),
    },
  ];
  const n = (v: number | null, d: number) => (v === null ? "—" : formatNumber(v, locale, d));
  return (
    <EditableTable<ProductRow>
      testId="products-table"
      rows={rows}
      fields={fields}
      canEdit={canEdit}
      searchKeys={["name", "tradeName", "category"]}
      newRow={() => ({
        id: "new",
        name: "",
        tradeName: null,
        safetyClass: null,
        category: "HFC",
        isStock: false,
        splitEuCn: false,
        defaultEuPct: null,
        gwp: null,
        stdCost: null,
        stockOrder: null,
        aerosolGradeId: null,
        costRef: null,
        nonStockCost: null,
        recipeTotal: 1,
        igf: 0,
      })}
      onSave={(row, isNew) => saveProduct(row, isNew)}
      onDelete={(row) => deleteProduct(row.id)}
      extra={[
        { header: t("costRef"), render: (r) => n(r.costRef, 2), numeric: true },
        { header: t("nonStockCost"), render: (r) => n(r.nonStockCost, 2), numeric: true },
        { header: t("igf"), render: (r) => n(r.igf, 2), numeric: true },
        {
          header: t("recipe"),
          numeric: true,
          render: (r) => (
            <Link
              href={`/products/${r.id}`}
              className={`hover:underline ${Math.abs(r.recipeTotal - 1) > 1e-9 ? "font-semibold text-amber-800" : "text-brand-text"}`}
            >
              {formatNumber(Math.round(r.recipeTotal * 1e4) / 100, locale)} % →
            </Link>
          ),
        },
      ]}
    />
  );
}
