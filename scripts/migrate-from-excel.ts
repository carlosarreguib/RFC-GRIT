/**
 * One-off migration Excel -> Supabase (docs/PLAN.md, phase 5).
 *
 *   npm run migrate:excel -- --dry-run     parse + validate + report, no database access
 *   npm run migrate:excel                  import (refuses if the tables already have data)
 *   npm run migrate:excel -- --reset       replace existing data (companies, products, lines)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local. Runs locally only.
 * The import is ONE transaction (SQL function import_excel_data): all or nothing.
 * Done on 2026-12-14. The function was dropped afterwards (migration ...006): to repeat the import
 * re-create it from supabase/migrations/20261214000005_import_function.sql first.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import {
  resolveCurrentMonth,
  runEngine,
  todayInBusinessZone,
  validatePurchase,
  validateSale,
} from "../src/engine";
import { buildImportPayload, findUnresolved } from "../src/lib/excel/import-payload";
import { loadWorkbook, parseWorkbook } from "../src/lib/excel/parse";
import type { Database } from "../src/types/database";

const EXPECTED = {
  products: 66,
  companies: 352,
  purchases: 240,
  purchaseOnly: 221,
  openings: 19,
  sales: 7091,
};
const REPORT_PATH = "data/migration-report.md";

const args = new Set(process.argv.slice(2));
const fileArg =
  process.argv.slice(2).find((a) => a.endsWith(".xlsx")) ?? "data/RFC_Refrigerants.xlsx";
const dryRun = args.has("--dry-run");
const reset = args.has("--reset");

const fmt = (n: number) => n.toLocaleString("es-ES");
const row = (id: string) => id.slice(1); // "P12" -> Excel row 12

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const t0 = Date.now();

  const parsed = parseWorkbook(await loadWorkbook(fileArg));
  const { input: i } = parsed;
  const unresolved = findUnresolved(parsed);

  // engine run only to reuse the mandatory-field validation (R: DOMAIN_RULES §8)
  const engine = runEngine(i, {
    currentMonth: resolveCurrentMonth(null, todayInBusinessZone(new Date())),
  });
  const purchaseIssues = i.purchases
    .map((l) => ({
      l,
      issues: validatePurchase(l, engine.ctx).filter((x) => x.code === "required"),
    }))
    .filter((x) => x.issues.length > 0);
  const saleIssues = i.sales
    .map((l) => ({ l, issues: validateSale(l, engine.ctx).filter((x) => x.code === "required") }))
    .filter((x) => x.issues.length > 0);
  const pendingOpenings = i.purchases.filter(
    (l) => l.type === "Opening" && l.deliveryDate === i.settings.openingDate && l.qty === 0,
  );

  const excelCounts = {
    products: i.products.length,
    companies: parsed.lists.companies.length,
    purchases: i.purchases.length,
    purchaseOnly: i.purchases.filter((l) => l.type === "Purchase").length,
    openings: i.purchases.filter((l) => l.type === "Opening").length,
    sales: i.sales.length,
  };

  let dbCounts: Record<string, number> | null = null;
  let dbChecks: Array<{ name: string; excel: number; db: number }> = [];
  let importResult: Record<string, number> | null = null;
  let error: string | null = null;

  if (unresolved.length > 0) {
    error = "Unresolved names (see report): nothing was imported.";
  } else if (!dryRun) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key)
      throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
    const supabase = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const count = async (t: "products" | "companies" | "purchases" | "sales") =>
      (await supabase.from(t).select("*", { count: "exact", head: true })).count ?? 0;
    const before = {
      products: await count("products"),
      companies: await count("companies"),
      purchases: await count("purchases"),
      sales: await count("sales"),
    };
    if (!reset && Object.values(before).some((n) => n > 0)) {
      console.error(
        `The tables already contain data (${JSON.stringify(before)}). Use --reset to replace it.`,
      );
      process.exit(1);
    }

    const payload = buildImportPayload(parsed, reset);
    console.log(
      `Importing (${(JSON.stringify(payload).length / 1e6).toFixed(1)} MB payload, one transaction)…`,
    );
    // the function only exists while migration 20261214000005 is applied (it is dropped by ...006)
    const { data, error: rpcError } = await supabase.rpc(
      "import_excel_data" as never,
      { payload } as never,
    );
    if (rpcError) {
      error = `Import failed and was rolled back: ${rpcError.message}`;
    } else {
      importResult = data as Record<string, number>;
      dbCounts = {
        products: await count("products"),
        companies: await count("companies"),
        purchases: await count("purchases"),
        sales: await count("sales"),
      };
      // control totals: Excel vs database
      const sumRows = async (table: "purchases" | "sales") => {
        let total = 0;
        for (let from = 0; ; from += 1000) {
          const { data: rows } = await supabase
            .from(table)
            .select("qty")
            .range(from, from + 999);
          if (!rows?.length) break;
          total += rows.reduce((a, r) => a + (r.qty ?? 0), 0);
          if (rows.length < 1000) break;
        }
        return total;
      };
      dbChecks = [
        {
          name: "Σ qty compras (kg)",
          excel: i.purchases.reduce((a, l) => a + (l.qty ?? 0), 0),
          db: await sumRows("purchases"),
        },
        {
          name: "Σ qty ventas (kg)",
          excel: i.sales.reduce((a, l) => a + (l.qty ?? 0), 0),
          db: await sumRows("sales"),
        },
      ];
    }
  }

  // ---------------- report
  const L: string[] = [];
  L.push("# Informe de migración Excel → Supabase", "");
  L.push(`- Fecha: ${new Date().toISOString()}`);
  L.push(`- Fichero: \`${fileArg}\``);
  L.push(
    `- Modo: ${dryRun ? "**dry-run** (sin acceso a la base de datos)" : reset ? "importación con `--reset`" : "importación"}`,
  );
  L.push(
    `- Resultado: ${error ? `**ERROR** – ${error}` : dryRun ? "validación correcta" : "**importación correcta**"}`,
  );
  L.push(`- Duración: ${((Date.now() - t0) / 1000).toFixed(1)} s`, "");

  L.push(
    "## Recuentos",
    "",
    "| Concepto | Esperado | Excel | Base de datos |",
    "|---|---:|---:|---:|",
  );
  const dbOf = (k: string) => (dbCounts ? String(dbCounts[k] ?? "–") : "–");
  L.push(`| Productos | ${EXPECTED.products} | ${excelCounts.products} | ${dbOf("products")} |`);
  L.push(`| Empresas | ${EXPECTED.companies} | ${excelCounts.companies} | ${dbOf("companies")} |`);
  L.push(
    `| Compras (total) | ${EXPECTED.purchases} | ${excelCounts.purchases} | ${dbOf("purchases")} |`,
  );
  L.push(`| · Purchase | ${EXPECTED.purchaseOnly} | ${excelCounts.purchaseOnly} | – |`);
  L.push(`| · Opening | ${EXPECTED.openings} | ${excelCounts.openings} | – |`);
  L.push(`| Ventas | ${EXPECTED.sales} | ${excelCounts.sales} | ${dbOf("sales")} |`, "");
  L.push(
    "> Nota: DOMAIN_RULES indicaba 353 empresas. La tabla `tblCompanies` (T4:V357) tiene 353 filas pero la fila 322 está completamente vacía, así que hay **352 empresas reales**.",
    "",
  );

  if (dbChecks.length) {
    L.push(
      "## Totales de control",
      "",
      "| Control | Excel | Base de datos | Diferencia |",
      "|---|---:|---:|---:|",
    );
    for (const c of dbChecks)
      L.push(`| ${c.name} | ${fmt(c.excel)} | ${fmt(c.db)} | ${fmt(c.db - c.excel)} |`);
    L.push("");
  }

  L.push("## Nombres sin resolver", "");
  if (unresolved.length === 0)
    L.push(
      "Ninguno: todos los productos, empresas, estados, mercados, incoterms y comerciales de las líneas existen en las listas.",
      "",
    );
  else {
    L.push("| Tipo | Valor | Líneas |", "|---|---|---:|");
    for (const u of unresolved) L.push(`| ${u.kind} | ${u.value} | ${u.lines} |`);
    L.push("");
  }

  L.push(`## Líneas con datos obligatorios vacíos`, "");
  L.push(`- Compras: **${purchaseIssues.length}**`, `- Ventas: **${saleIssues.length}**`, "");
  const listIssues = (title: string, items: typeof purchaseIssues | typeof saleIssues) => {
    if (items.length === 0) return;
    L.push(
      `### ${title} (primeras 50)`,
      "",
      "| Fila Excel | Producto | Campos vacíos |",
      "|---:|---|---|",
    );
    for (const { l, issues } of items.slice(0, 50))
      L.push(`| ${row(l.id)} | ${l.product} | ${issues.map((x) => x.field).join(", ")} |`);
    L.push("");
  };
  listIssues("Compras", purchaseIssues);
  listIssues("Ventas", saleIssues);

  L.push(
    `## Aperturas de ${i.settings.openingDate.slice(0, 4)} con qty = 0 (pendientes de inventario)`,
    "",
  );
  L.push(
    `Se importan tal cual: **${pendingOpenings.length}** líneas. El RFC las muestra como "Pending opening stock" hasta que se cargue el inventario real.`,
    "",
  );
  if (pendingOpenings.length) {
    L.push("| Fila Excel | Producto | Origen | Precio |", "|---:|---|---|---:|");
    for (const l of pendingOpenings)
      L.push(`| ${row(l.id)} | ${l.product} | ${l.origin ?? "–"} | ${l.price ?? "–"} |`);
    L.push("");
  }

  L.push(
    "## Productos con receta ≠ 100 %",
    "",
    engine.quality.productsRecipeNot100.length
      ? engine.quality.productsRecipeNot100.join(", ")
      : "Ninguno.",
    "",
  );
  if (importResult)
    L.push(
      "## Respuesta de la función de importación",
      "",
      "```json",
      JSON.stringify(importResult, null, 2),
      "```",
      "",
    );

  mkdirSync("data", { recursive: true });
  writeFileSync(REPORT_PATH, L.join("\n"));
  console.log(`Report written to ${REPORT_PATH}`);
  console.log(error ?? (dryRun ? "Dry run OK." : "Import OK."));
  if (error) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
