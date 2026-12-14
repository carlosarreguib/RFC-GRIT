import { existsSync, readFileSync } from "node:fs";
import { loadWorkbook, parseWorkbook, type ParsedWorkbook } from "@/lib/excel/parse";
import { createClient } from "@supabase/supabase-js";
import { runEngine, type EngineInput, type EngineResult } from "@/engine";
import { loadEngineInput } from "@/lib/data/load-engine-input";
import type { Database } from "@/types/database";

export const EXCEL_PATH = "data/RFC_Refrigerants.xlsx";
export const FIXTURES_DIR = "tests/fixtures";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

/**
 * Where the engine input comes from: the Excel (default) or the migrated Supabase database
 * (`GOLDEN_SOURCE=db`, see `npm run test:golden:db`). The expected values are always the Excel's.
 */
export const GOLDEN_SOURCE = process.env.GOLDEN_SOURCE === "db" ? "db" : "excel";
const hasDbEnv = !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SECRET_KEY;

/** Golden tests need the extracted fixtures (gitignored) and the Excel (or the database). */
export const hasGoldenData =
  existsSync(`${FIXTURES_DIR}/sales.json`) &&
  (GOLDEN_SOURCE === "db" ? hasDbEnv : existsSync(EXCEL_PATH));

export const CURRENT_MONTH = "2026-12-01";

export function fixture<T = Record<string, unknown>>(name: string): T {
  return JSON.parse(readFileSync(`${FIXTURES_DIR}/${name}.json`, "utf8")) as T;
}

let parsed: Promise<ParsedWorkbook> | null = null;
export function parsedWorkbook(): Promise<ParsedWorkbook> {
  parsed ??= loadWorkbook(EXCEL_PATH).then(parseWorkbook);
  return parsed;
}

let goldenInputPromise: Promise<EngineInput> | null = null;
/** Engine input from the configured source. */
export function goldenInput(): Promise<EngineInput> {
  goldenInputPromise ??=
    GOLDEN_SOURCE === "db"
      ? loadEngineInput(
          createClient<Database>(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.SUPABASE_SECRET_KEY!,
            {
              auth: { persistSession: false, autoRefreshToken: false },
            },
          ),
        )
      : parsedWorkbook().then((p) => p.input);
  return goldenInputPromise;
}

const cache = new Map<string, EngineResult>();
export async function engineResult(adjustmentsConsumeForecast: boolean): Promise<EngineResult> {
  const key = String(adjustmentsConsumeForecast);
  let r = cache.get(key);
  if (!r) {
    const input = await goldenInput();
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
