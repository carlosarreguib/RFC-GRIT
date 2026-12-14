import type { DashboardKpis } from "@/engine";

export interface KpiItem {
  id: string;
  /** message key under `dashboard.kpi` */
  label: string;
  value: number | null;
  unit?: string;
  kind: "int" | "num1" | "num2" | "percent";
}

/** The Dashboard indicators in display order (shared by the screen exports). */
export function kpiList(k: DashboardKpis): KpiItem[] {
  return [
    { id: "sales-t", label: "salesT", value: k.countedSalesT, unit: "t", kind: "num1" },
    { id: "sales-keur", label: "salesKEur", value: k.countedSalesKEur, unit: "k€", kind: "num1" },
    { id: "purchases-t", label: "purchasesT", value: k.countedPurchasesT, unit: "t", kind: "num1" },
    {
      id: "purchases-keur",
      label: "purchasesKEur",
      value: k.countedPurchasesKEur,
      unit: "k€",
      kind: "num1",
    },
    { id: "lines", label: "lines", value: k.lines, kind: "int" },
    { id: "margin", label: "margin", value: k.marginKEur, unit: "k€", kind: "num1" },
    { id: "margin-pct", label: "marginPct", value: k.marginPct, kind: "percent" },
    { id: "avg-sales", label: "avgSales", value: k.avgSalesPrice, unit: "€/kg", kind: "num2" },
    {
      id: "avg-purchase",
      label: "avgPurchase",
      value: k.avgPurchasePrice,
      unit: "€/kg",
      kind: "num2",
    },
    { id: "gross", label: "gross", value: k.grossOfferedKEur, unit: "k€", kind: "num1" },
    { id: "pipeline", label: "pipeline", value: k.weightedPipelineKEur, unit: "k€", kind: "num1" },
    { id: "conversion", label: "conversion", value: k.conversion, kind: "percent" },
    { id: "reclaimed", label: "reclaimed", value: k.reclaimedSalesT, unit: "t", kind: "num1" },
    { id: "breaks", label: "breaks", value: k.positionsWithBreak, kind: "int" },
    { id: "quota-left", label: "quotaLeft", value: k.remainingQuota, unit: "tCO2eq", kind: "num1" },
    { id: "sales-margin", label: "salesWithMargin", value: k.salesWithMargin, kind: "int" },
  ];
}
