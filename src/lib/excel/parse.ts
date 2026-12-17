import ExcelJS from "exceljs";
import type {
  Category,
  Channel,
  EngineInput,
  MarketDef,
  Origin,
  Product,
  PurchaseInput,
  PurchaseType,
  SaleInput,
  SaleType,
  StatusDef,
} from "@/engine/types";

export interface CompanyRow {
  name: string;
  role: string | null;
  market: string | null;
}

export interface ParsedWorkbook {
  input: EngineInput;
  lists: {
    purchaseTypes: string[];
    salesTypes: string[];
    origins: string[];
    reps: string[];
    incoterms: string[];
    companies: CompanyRow[];
  };
}

type Raw = ExcelJS.CellValue | { result?: unknown } | undefined;

/** Plain value of a cell: formulas → cached result, rich text → string, dates → `YYYY-MM-DD`. */
function cellValue(cell: ExcelJS.Cell): string | number | boolean | null {
  const v = cell.value as Raw;
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v && Array.isArray(v.richText)) return v.richText.map((r) => r.text).join("");
    if ("formula" in v || "sharedFormula" in v) {
      const r = cell.result as unknown;
      if (r instanceof Date) return r.toISOString().slice(0, 10);
      if (r === undefined || r === null || r === "") return null;
      if (typeof r === "object") return null; // error values
      return r as string | number | boolean;
    }
    if ("text" in v && typeof (v as { text: unknown }).text === "string")
      return (v as { text: string }).text; // hyperlink
    return null;
  }
  return v as string | number | boolean;
}

const str = (c: ExcelJS.Cell): string | null => {
  const v = cellValue(c);
  if (v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};
const numOrNull = (c: ExcelJS.Cell): number | null => {
  const v = cellValue(c);
  if (v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const yes = (c: ExcelJS.Cell) => str(c)?.toLowerCase() === "yes";
const dateStr = (c: ExcelJS.Cell): string | null => {
  const v = cellValue(c);
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
};

function listColumn(ws: ExcelJS.Worksheet, col: number, firstRow = 5): string[] {
  const out: string[] = [];
  for (let r = firstRow; r <= ws.rowCount; r++) {
    const s = str(ws.getCell(r, col));
    if (s === null) break;
    out.push(s);
  }
  return out;
}

function sheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const ws = wb.getWorksheet(name);
  if (!ws) throw new Error(`Sheet not found: ${name}`);
  return ws;
}

/** Last row of a table: first row (from `first`) where the key column is empty. */
function lastDataRow(ws: ExcelJS.Worksheet, first: number, keyCols: number[]): number {
  let last = first - 1;
  for (let r = first; r <= ws.rowCount; r++) {
    if (keyCols.some((c) => str(ws.getCell(r, c)) !== null)) last = r;
    else if (r > last + 5) break;
  }
  return last;
}

/** Display order of the stock positions (DOMAIN_RULES �3.1); becomes `products.stock_order` in the DB. */
const STOCK_ORDER = [
  "R-134a",
  "R-410A",
  "R-125",
  "R-32",
  "R-227ea",
  "R-1234ze",
  "R-1234ze (A)",
  "R-1234yf",
  "R-448A",
  "R-449A",
  "R-513A",
  "R-454B",
  "R-454C",
  "R-455A",
];
const CATEGORIES = new Set(["HFC", "HFO", "HC", "Others"]);

export function parseSettings(wb: ExcelJS.Workbook): EngineInput["settings"] {
  const ws = sheet(wb, "Settings");
  const opening = dateStr(ws.getCell("C5"));
  if (!opening) throw new Error("Settings!C5 (opening date) is empty");
  const quotas: Record<number, number | null> = {};
  for (let r = 5; r <= 22; r++) {
    const year = numOrNull(ws.getCell(r, 5));
    if (year !== null) quotas[year] = numOrNull(ws.getCell(r, 6));
  }
  return { openingDate: opening, pipelineThreshold: numOrNull(ws.getCell("C9")), quotas };
}

export function parseProducts(wb: ExcelJS.Workbook): Product[] {
  const ws = sheet(wb, "Products");
  const headerRow = 4;
  const recipeCols: Array<{ col: number; name: string }> = [];
  for (let c = 10; c <= 29; c++) {
    const name = str(ws.getCell(headerRow, c));
    if (name) recipeCols.push({ col: c, name });
  }
  const products: Product[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const name = str(ws.getCell(r, 1));
    if (!name) break;
    // the explanatory note under the table is a merged cell: stop at the first row without a category
    const category = str(ws.getCell(r, 3));
    if (!category || !CATEGORIES.has(category)) break;
    const recipe: Record<string, number> = {};
    for (const { col, name: comp } of recipeCols) {
      const share = numOrNull(ws.getCell(r, col));
      if (share !== null && share !== 0) recipe[comp] = share;
    }
    products.push({
      name,
      tradeName: str(ws.getCell(r, 2)),
      safetyClass: null,
      category: category as Category,
      isStock: yes(ws.getCell(r, 4)),
      stockOrder: STOCK_ORDER.indexOf(name) >= 0 ? STOCK_ORDER.indexOf(name) : null,
      splitEuCn: yes(ws.getCell(r, 5)),
      defaultEuPct: numOrNull(ws.getCell(r, 6)),
      gwp: numOrNull(ws.getCell(r, 7)),
      stdCost: numOrNull(ws.getCell(r, 8)),
      recipe,
      aerosolGradeProduct: null,
    });
  }
  // The workbook models the aerosol grade of R-1234ze implicitly; make it explicit in the domain model.
  const names = new Set(products.map((p) => p.name));
  const ze = products.find((p) => p.name === "R-1234ze");
  if (ze && names.has("R-1234ze (A)")) ze.aerosolGradeProduct = "R-1234ze (A)";
  return products;
}

export function parsePurchases(wb: ExcelJS.Workbook): PurchaseInput[] {
  const ws = sheet(wb, "Purchases");
  const first = 5;
  const last = lastDataRow(ws, first, [1, 5]);
  const out: PurchaseInput[] = [];
  for (let r = first; r <= last; r++) {
    const row = ws.getRow(r);
    const c = (i: number) => row.getCell(i);
    if (str(c(1)) === null && str(c(5)) === null) continue;
    out.push({
      id: `P${r}`,
      type: str(c(1)) as PurchaseType,
      rep: str(c(2)),
      orderDate: dateStr(c(3)),
      deliveryDate: dateStr(c(4)),
      product: str(c(5)) ?? "",
      reclaimed: yes(c(6)),
      qty: numOrNull(c(7)),
      origin: str(c(8)) as Origin | null,
      supplier: str(c(9)),
      price: numOrNull(c(10)),
      incoterm: str(c(11)),
      status: str(c(12)),
      prob: numOrNull(c(13)),
      notes: str(c(14)),
      source: str(c(45)),
    });
  }
  return out;
}

const EU_COLS: Array<[string, number]> = [
  ["R-134a", 13],
  ["R-410A", 14],
  ["R-125", 15],
  ["R-32", 16],
  ["R-227ea", 17],
];

export function parseSales(wb: ExcelJS.Workbook): SaleInput[] {
  const ws = sheet(wb, "Sales");
  const first = 4;
  const last = lastDataRow(ws, first, [1, 4]);
  const out: SaleInput[] = [];
  for (let r = first; r <= last; r++) {
    const row = ws.getRow(r);
    const c = (i: number) => row.getCell(i);
    if (str(c(1)) === null && str(c(4)) === null) continue;
    const euPct: Record<string, number | null> = {};
    for (const [comp, col] of EU_COLS) euPct[comp] = numOrNull(c(col));
    out.push({
      id: `S${r}`,
      type: str(c(1)) as SaleType,
      rep: str(c(2)),
      date: dateStr(c(3)),
      product: str(c(4)) ?? "",
      reclaimed: yes(c(5)),
      qty: numOrNull(c(6)),
      market: str(c(7)),
      customer: str(c(8)),
      price: numOrNull(c(9)),
      incoterm: str(c(10)),
      status: str(c(11)),
      prob: numOrNull(c(12)),
      euPct,
      aerosolPct: numOrNull(c(18)),
      notes: str(c(19)),
    });
  }
  return out;
}

export function parseLists(wb: ExcelJS.Workbook): {
  statuses: StatusDef[];
  markets: MarketDef[];
  lists: ParsedWorkbook["lists"];
} {
  const ws = sheet(wb, "Lists");
  const statuses: StatusDef[] = [];
  for (let r = 5; r <= ws.rowCount; r++) {
    const name = str(ws.getCell(r, 1));
    if (!name) break;
    statuses.push({
      name,
      basis: str(ws.getCell(r, 2)) as StatusDef["basis"],
      probability: numOrNull(ws.getCell(r, 3)) ?? 0,
    });
  }
  const markets: MarketDef[] = [];
  for (let r = 5; r <= ws.rowCount; r++) {
    const name = str(ws.getCell(r, 9));
    if (!name) break;
    markets.push({ name, channel: str(ws.getCell(r, 10)) as Channel });
  }
  const companies: CompanyRow[] = [];
  for (let r = 5; r <= ws.rowCount; r++) {
    const name = str(ws.getCell(r, 20));
    if (!name) continue;
    companies.push({ name, role: str(ws.getCell(r, 21)), market: str(ws.getCell(r, 22)) });
  }
  return {
    statuses,
    markets,
    lists: {
      purchaseTypes: listColumn(ws, 5),
      salesTypes: listColumn(ws, 7),
      origins: listColumn(ws, 12),
      reps: listColumn(ws, 14),
      incoterms: listColumn(ws, 16),
      companies,
    },
  };
}

export function parseWorkbook(wb: ExcelJS.Workbook): ParsedWorkbook {
  const { statuses, markets, lists } = parseLists(wb);
  return {
    input: {
      settings: parseSettings(wb),
      statuses,
      markets,
      products: parseProducts(wb),
      purchases: parsePurchases(wb),
      sales: parseSales(wb),
    },
    lists,
  };
}

export async function loadWorkbook(path: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  return wb;
}
