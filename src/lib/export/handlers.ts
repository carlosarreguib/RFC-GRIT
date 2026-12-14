import "server-only";
import { getLocale, getTranslations } from "next-intl/server";
import { dashboard, purchaseForecast, salesForecast } from "@/engine";
import { purchaseSpecs } from "@/app/(app)/purchases/purchase-specs";
import { saleSpecs } from "@/app/(app)/sales/sale-specs";
import type { GridLocale } from "@/components/grid/parsers";
import type { CurrentUser } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { purchaseRow, saleRow } from "@/lib/data/grid-rows";
import { createClient } from "@/lib/supabase/server";
import { parseDashboardFilters } from "@/lib/view/dashboard-params";
import { parsePurchaseForecast, parseSalesForecast } from "@/lib/view/forecast-params";
import { allWorkbook } from "./all-xlsx";
import { makeExportCtx, type ExportCtx, type Tr } from "./context";
import { dashboardFilterList, forecastFilterList } from "./filters-text";
import { gridWorkbook } from "./grid-xlsx";
import {
  dashboardWorkbook,
  purchaseForecastWorkbook,
  rfcWorkbook,
  salesForecastWorkbook,
} from "./view-xlsx";
import { XLSX_TYPE } from "./xlsx";

export interface ExportFile {
  body: Buffer;
  type: string;
  filename: string;
}

export const PDF_TYPE = "application/pdf";
export type Params = Record<string, string | string[] | undefined>;

export async function exportContext(user: CurrentUser): Promise<ExportCtx> {
  const locale = (await getLocale()) as GridLocale;
  const tr = await getTranslations();
  const t: Tr = (key, values) => tr(key as never, values as never);
  return makeExportCtx(locale, t, user.fullName || user.email);
}

/** GET exports: the screen's filters come in the query string (same names as the page URLs). */
export async function exportView(
  kind: string,
  format: "xlsx" | "pdf",
  params: Params,
  user: CurrentUser,
): Promise<ExportFile | null> {
  const ctx = await exportContext(user);
  const r = await getEngineResult();
  const name = (base: string, ext: string) => `rfc-${base}-${ctx.stamp}.${ext}`;

  switch (kind) {
    case "dashboard": {
      const filters = parseDashboardFilters(params);
      const d = dashboard(
        {
          movements: r.movements,
          rfc: r.rfc,
          settings: r.input.settings,
          currentMonth: r.currentMonth,
        },
        filters,
      );
      const list = dashboardFilterList(filters, ctx.t);
      if (format === "pdf") {
        const { dashboardPdf } = await import("./pdf/dashboard-pdf");
        return {
          body: await dashboardPdf(r, d, list, ctx),
          type: PDF_TYPE,
          filename: name("dashboard", "pdf"),
        };
      }
      return {
        body: await dashboardWorkbook(r, d, list, ctx),
        type: XLSX_TYPE,
        filename: name("dashboard", "xlsx"),
      };
    }
    case "rfc": {
      if (format === "pdf") {
        const { rfcPdf } = await import("./pdf/rfc-pdf");
        return { body: await rfcPdf(r, ctx), type: PDF_TYPE, filename: name("rfc", "pdf") };
      }
      return { body: await rfcWorkbook(r, ctx), type: XLSX_TYPE, filename: name("rfc", "xlsx") };
    }
    case "purchase-forecast": {
      const f = parsePurchaseForecast(params, r.currentMonth);
      const res = purchaseForecast(r.movements, r.ctx.products, r.zeProducts, r.input.settings, f);
      const list = forecastFilterList(f, ctx.t);
      if (format === "pdf") {
        const { purchaseForecastPdf } = await import("./pdf/forecast-pdf");
        return {
          body: await purchaseForecastPdf(res, f.year, r.currentMonth, list, ctx),
          type: PDF_TYPE,
          filename: name("purchase-forecast", "pdf"),
        };
      }
      return {
        body: await purchaseForecastWorkbook(res, f.year, list, ctx),
        type: XLSX_TYPE,
        filename: name("purchase-forecast", "xlsx"),
      };
    }
    case "sales-forecast": {
      const f = parseSalesForecast(params, r.currentMonth);
      const res = salesForecast(r.movements, f);
      const list = forecastFilterList(f, ctx.t);
      if (format === "pdf") {
        const { salesForecastPdf } = await import("./pdf/forecast-pdf");
        return {
          body: await salesForecastPdf(res, f.year, r.currentMonth, list, ctx),
          type: PDF_TYPE,
          filename: name("sales-forecast", "pdf"),
        };
      }
      return {
        body: await salesForecastWorkbook(res, f.year, list, ctx),
        type: XLSX_TYPE,
        filename: name("sales-forecast", "xlsx"),
      };
    }
    case "all": {
      if (user.role !== "admin" || format !== "xlsx") return null;
      const supabase = await createClient();
      const [companies, reps, incoterms] = await Promise.all([
        supabase.from("companies").select("name, role, market").order("name"),
        supabase.from("reps").select("code, name, active").order("code"),
        supabase.from("incoterms").select("code").order("code"),
      ]);
      const body = await allWorkbook(
        r,
        {
          companies: companies.data ?? [],
          reps: reps.data ?? [],
          incoterms: (incoterms.data ?? []).map((i) => i.code),
        },
        ctx,
      );
      return { body, type: XLSX_TYPE, filename: name("full-export", "xlsx") };
    }
    default:
      return null;
  }
}

/** POST exports of the line grids: the client sends the ids it is showing (filters, search, order). */
export async function exportGrid(
  kind: "purchases" | "sales",
  ids: string[],
  user: CurrentUser,
): Promise<ExportFile> {
  const ctx = await exportContext(user);
  const r = await getEngineResult();
  const name = `rfc-${kind}-${ctx.stamp}.xlsx`;

  if (kind === "purchases") {
    const byId = new Map(r.purchases.map((l) => [l.id, l]));
    const rows = ids.flatMap((id) => (byId.has(id) ? [purchaseRow(byId.get(id)!)] : []));
    return {
      body: await gridWorkbook(ctx.t("nav.purchases"), rows, purchaseSpecs(user.role), ctx),
      type: XLSX_TYPE,
      filename: name,
    };
  }
  const byId = new Map(r.sales.map((l) => [l.id, l]));
  const rows = ids.flatMap((id) => (byId.has(id) ? [saleRow(byId.get(id)!)] : []));
  return {
    body: await gridWorkbook(ctx.t("nav.sales"), rows, saleSpecs(user.role), ctx),
    type: XLSX_TYPE,
    filename: name,
  };
}

export function fileResponse(file: ExportFile): Response {
  return new Response(new Uint8Array(file.body), {
    headers: {
      "Content-Type": file.type,
      "Content-Disposition": `attachment; filename="${file.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
