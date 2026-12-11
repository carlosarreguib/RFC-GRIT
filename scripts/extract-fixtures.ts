/**
 * Extracts the *cached calculated values* of the Excel (exceljs `cell.result`) into
 * tests/fixtures/*.json (gitignored: real customers and prices).
 * Usage: npm run fixtures:extract [-- path/to/file.xlsx]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type ExcelJS from "exceljs";
import { loadWorkbook } from "../src/lib/excel/parse";

type Plain = string | number | boolean | null;

function plain(cell: ExcelJS.Cell): Plain {
  const v = cell.value as unknown;
  if (v === null || v === undefined) return null;
  let r: unknown = v;
  if (typeof v === "object" && !(v instanceof Date)) {
    if ("formula" in v || "sharedFormula" in v) r = cell.result;
    else if ("richText" in v)
      r = (v as { richText: Array<{ text: string }> }).richText.map((x) => x.text).join("");
  }
  if (r === undefined || r === null || r === "") return null;
  if (r instanceof Date) return r.toISOString().slice(0, 10);
  if (typeof r === "object") {
    const e = (r as { error?: string }).error;
    return e ?? null;
  }
  return r as Plain;
}

const header = (ws: ExcelJS.Worksheet, row: number, col: number) =>
  String(plain(ws.getCell(row, col)) ?? "")
    .replace(/\s+/g, " ")
    .trim();

function rangeRows(
  ws: ExcelJS.Worksheet,
  r0: number,
  r1: number,
  c0: number,
  c1: number,
): Plain[][] {
  const out: Plain[][] = [];
  for (let r = r0; r <= r1; r++) {
    const row: Plain[] = [];
    for (let c = c0; c <= c1; c++) row.push(plain(ws.getCell(r, c)));
    out.push(row);
  }
  return out;
}

function cellMap(ws: ExcelJS.Worksheet): Record<string, Plain> {
  const out: Record<string, Plain> = {};
  ws.eachRow((row) =>
    row.eachCell((cell) => {
      const v = plain(cell);
      if (v !== null) out[cell.address] = v;
    }),
  );
  return out;
}

async function main() {
  const file = process.argv[2] ?? "data/RFC_Refrigerants.xlsx";
  const outDir = join("tests", "fixtures");
  mkdirSync(outDir, { recursive: true });
  const wb = await loadWorkbook(file);
  const write = (name: string, data: unknown) => {
    const path = join(outDir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(data));
    console.log("wrote", path);
  };

  // ---- Purchases (header row 4, data from 5)
  {
    const ws = wb.getWorksheet("Purchases")!;
    const posCols: Array<[string, number]> = [];
    for (let c = 26; c <= 44; c++) posCols.push([header(ws, 4, c).replace(/^kg /, ""), c]);
    const rows: Record<string, unknown> = {};
    for (let r = 5; r <= ws.rowCount; r++) {
      if (plain(ws.getCell(r, 1)) === null && plain(ws.getCell(r, 5)) === null) continue;
      const positions: Record<string, Plain> = {};
      for (const [k, c] of posCols) positions[k] = plain(ws.getCell(r, c));
      rows[`P${r}`] = {
        basis: plain(ws.getCell(r, 19)),
        effProb: plain(ws.getCell(r, 20)),
        amount: plain(ws.getCell(r, 21)),
        countedKg: plain(ws.getCell(r, 22)),
        countedAmount: plain(ws.getCell(r, 23)),
        tco2eq: plain(ws.getCell(r, 24)),
        quotaTco2eq: plain(ws.getCell(r, 25)),
        positions,
      };
    }
    write("purchases.json", rows);
  }

  // ---- Sales (header row 3, data from 4)
  {
    const ws = wb.getWorksheet("Sales")!;
    const posCols: Array<[string, number]> = [];
    for (let c = 32; c <= 50; c++) posCols.push([header(ws, 3, c).replace(/\(A\)2$/, "(A)"), c]);
    const rows: Record<string, unknown> = {};
    for (let r = 4; r <= ws.rowCount; r++) {
      if (plain(ws.getCell(r, 1)) === null && plain(ws.getCell(r, 4)) === null) continue;
      const positions: Record<string, Plain> = {};
      for (const [k, c] of posCols) positions[k] = plain(ws.getCell(r, c));
      rows[`S${r}`] = {
        channel: plain(ws.getCell(r, 20)),
        basis: plain(ws.getCell(r, 26)),
        effProb: plain(ws.getCell(r, 27)),
        amount: plain(ws.getCell(r, 28)),
        weightedAmount: plain(ws.getCell(r, 29)),
        countedKg: plain(ws.getCell(r, 30)),
        countedAmount: plain(ws.getCell(r, 31)),
        salesOrigin: plain(ws.getCell(r, 51)),
        cost: plain(ws.getCell(r, 52)),
        margin: plain(ws.getCell(r, 53)),
        marginPct: plain(ws.getCell(r, 54)),
        positions,
      };
    }
    write("sales.json", rows);
  }

  // ---- Products
  {
    const ws = wb.getWorksheet("Products")!;
    const rows: Record<string, unknown> = {};
    for (let r = 5; r <= 70; r++) {
      const name = plain(ws.getCell(r, 1));
      if (typeof name !== "string") continue;
      rows[name] = {
        costRef: plain(ws.getCell(r, 9)),
        selfPct: plain(ws.getCell(r, 30)),
        recipeTotal: plain(ws.getCell(r, 31)),
        nonStockCost: plain(ws.getCell(r, 32)),
      };
    }
    write("products.json", rows);
  }

  // ---- RFC: summary (B4:P51) and the per-position detail blocks (section 2)
  {
    const ws = wb.getWorksheet("RFC")!;
    write("rfc.json", {
      summary: rangeRows(ws, 4, 51, 1, 16),
      detail: rangeRows(ws, 53, 330, 1, 16),
    });
  }

  write("dashboard.json", cellMap(wb.getWorksheet("Dashboard")!));
  write("purchase-forecast.json", cellMap(wb.getWorksheet("Purchase Forecast")!));
  write("sales-forecast.json", cellMap(wb.getWorksheet("Sales Forecast")!));
}

main();
