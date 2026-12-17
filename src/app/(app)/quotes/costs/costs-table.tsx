"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Copy } from "lucide-react";
import { EditableTable, type FieldDef } from "@/components/editable-table";
import { formatNumber, type GridLocale } from "@/components/grid/parsers";
import { Button } from "@/components/ui/button";
import { saveQuoteCost } from "../actions";

export interface CostRow {
  /** product id */
  id: string;
  product: string;
  costEu: number | null;
  costCn: number | null;
  defaultCnPct: number | null;
  lastEu: number | null;
  lastCn: number | null;
  wacEu: number | null;
  wacCn: number | null;
}

export function CostsTable({ rows, canEdit }: { rows: CostRow[]; canEdit: boolean }) {
  const t = useTranslations("quotes.costs");
  const te = useTranslations("editable");
  const locale = useLocale() as GridLocale;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const fields: FieldDef<CostRow>[] = [
    {
      key: "product",
      label: t("product"),
      kind: "text",
      readOnly: () => true,
      display: (r) => <span className="font-medium">{r.product}</span>,
    },
    { key: "costEu", label: t("costEu"), kind: "number", nullable: true, width: "9rem" },
    { key: "costCn", label: t("costCn"), kind: "number", nullable: true, width: "9rem" },
    {
      key: "defaultCnPct",
      label: t("defaultCn"),
      kind: "percent",
      nullable: true,
      step: "1",
      width: "8rem",
    },
  ];
  const n = (v: number | null) =>
    v === null ? <span className="text-muted-foreground">—</span> : formatNumber(v, locale, 2);

  /** latest purchase price, or the WAC when the origin has no purchase */
  const copy = (r: CostRow) =>
    startTransition(async () => {
      const res = await saveQuoteCost({
        productId: r.id,
        costEu: r.lastEu ?? r.wacEu ?? r.costEu,
        costCn: r.lastCn ?? r.wacCn ?? r.costCn,
        defaultCnPct: r.defaultCnPct,
      });
      setMessage(
        res.ok
          ? { kind: "ok", text: t("copied") }
          : { kind: "error", text: te(`errors.${res.error}`) },
      );
      if (res.ok) router.refresh();
    });

  const extra: Array<{
    header: string;
    render: (r: CostRow) => React.ReactNode;
    numeric?: boolean;
  }> = [
    { header: t("lastEu"), render: (r) => n(r.lastEu), numeric: true },
    { header: t("lastCn"), render: (r) => n(r.lastCn), numeric: true },
    { header: t("wacEu"), render: (r) => n(r.wacEu), numeric: true },
    { header: t("wacCn"), render: (r) => n(r.wacCn), numeric: true },
  ];
  if (canEdit)
    extra.push({
      header: "",
      render: (r) =>
        (r.lastEu ?? r.lastCn ?? r.wacEu ?? r.wacCn) ? (
          <Button
            variant="ghost"
            size="xs"
            disabled={pending}
            title={t("copyTitle", { product: r.product })}
            aria-label={t("copyTitle", { product: r.product })}
            onClick={() => copy(r)}
          >
            <Copy aria-hidden />
            {t("copy")}
          </Button>
        ) : null,
    });

  return (
    <div className="flex flex-col gap-2">
      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={message.kind === "error" ? "text-destructive text-sm" : "text-sm"}
        >
          {message.text}
        </p>
      )}
      <EditableTable<CostRow>
        testId="quote-costs"
        rows={rows}
        fields={fields}
        canEdit={canEdit}
        searchKeys={["product"]}
        extra={extra}
        onSave={(r) =>
          saveQuoteCost({
            productId: r.id,
            costEu: r.costEu,
            costCn: r.costCn,
            defaultCnPct: r.defaultCnPct,
          })
        }
      />
    </div>
  );
}
