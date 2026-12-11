import { existsSync, readFileSync } from "node:fs";
import { loadWorkbook, parseWorkbook, type ParsedWorkbook } from "@/lib/excel/parse";
import { runEngine, type EngineResult } from "@/engine";

export const EXCEL_PATH = "data/RFC_Refrigerants.xlsx";
export const FIXTURES_DIR = "tests/fixtures";
/** Golden tests need the real Excel and extracted fixtures (both gitignored). */
export const hasGoldenData = existsSync(EXCEL_PATH) && existsSync(`${FIXTURES_DIR}/sales.json`);

export const CURRENT_MONTH = "2026-12-01";

export function fixture<T = Record<string, unknown>>(name: string): T {
  return JSON.parse(readFileSync(`${FIXTURES_DIR}/${name}.json`, "utf8")) as T;
}

let parsed: Promise<ParsedWorkbook> | null = null;
export function parsedWorkbook(): Promise<ParsedWorkbook> {
  parsed ??= loadWorkbook(EXCEL_PATH).then(parseWorkbook);
  return parsed;
}

const cache = new Map<string, EngineResult>();
export async function engineResult(adjustmentsConsumeForecast: boolean): Promise<EngineResult> {
  const key = String(adjustmentsConsumeForecast);
  let r = cache.get(key);
  if (!r) {
    const { input } = await parsedWorkbook();
    r = runEngine(input, { currentMonth: CURRENT_MONTH, adjustmentsConsumeForecast });
    cache.set(key, r);
  }
  return r;
}

export const TOL = 1e-6;

/** null/undefined count as "empty"; numbers compare within tolerance (relative for large values). */
export function same(a: unknown, b: unknown, tol = TOL): boolean {
  const ea = a === null || a === undefined || a === "";
  const eb = b === null || b === undefined || b === "";
  if (ea || eb) return ea && eb;
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
  }
  return a === b;
}
