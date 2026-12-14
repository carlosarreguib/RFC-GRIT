import { FileSpreadsheet, FileText } from "lucide-react";
import { getTranslations } from "next-intl/server";

type Params = Record<string, string | string[] | undefined>;

const linkClass =
  "border-input bg-background hover:bg-muted inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium";

/**
 * Download links for a screen: they carry the same query string as the page, so the file holds
 * exactly what the user is looking at (filters included).
 */
export async function ExportLinks({
  kind,
  params,
  pdf = true,
}: {
  kind: "dashboard" | "rfc" | "purchase-forecast" | "sales-forecast";
  params: Params;
  pdf?: boolean;
}) {
  const t = await getTranslations("export");
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (s !== undefined && s !== "" && k !== "format") qs.set(k, s);
  }
  const href = (format: string) =>
    `/api/export/${kind}?${new URLSearchParams({ ...Object.fromEntries(qs), format })}`;
  return (
    <div className="flex items-center gap-2" data-testid="export-links">
      <a className={linkClass} href={href("xlsx")} download data-testid="export-xlsx">
        <FileSpreadsheet className="size-4" aria-hidden /> {t("excel")}
      </a>
      {pdf && (
        <a className={linkClass} href={href("pdf")} download data-testid="export-pdf">
          <FileText className="size-4" aria-hidden /> {t("pdf")}
        </a>
      )}
    </div>
  );
}
