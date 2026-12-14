import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildImportPayload, findUnresolved } from "@/lib/excel/import-payload";
import type { ParsedWorkbook } from "@/lib/excel/parse";
import { BASE_INPUT, opening, purchase, sale } from "../unit/helpers";
import { createMigratedDb } from "./harness";
import { hasGoldenData, parsedWorkbook } from "../golden/load";

let pg: PGlite;

const parsed = (over: Partial<ParsedWorkbook["input"]> = {}): ParsedWorkbook => ({
  input: {
    ...BASE_INPUT,
    purchases: [
      opening("R-134a", 0),
      opening("R-1234ze", 1000, { origin: null, price: 4 }),
      purchase(),
    ],
    sales: [
      sale({ euPct: { "R-134a": 0.25 } }),
      sale({ product: "MIX", aerosolPct: 0.5 }),
      sale({ customer: "New Co", market: "EU" }),
    ],
    ...over,
  },
  lists: {
    purchaseTypes: ["Purchase", "Opening", "Adjustment"],
    salesTypes: ["Sale", "Adjustment"],
    origins: ["EU", "CN"],
    reps: ["FM", "JT"],
    incoterms: ["DAP", "DDP"],
    companies: [
      { name: "Sup", role: "Supplier", market: null },
      { name: "Cust", role: "Customer", market: "ES/PT" },
      { name: "New Co", role: "Customer", market: "EU" },
    ],
  },
});

const count = async (t: string) =>
  ((await pg.query<{ n: number }>(`select count(*)::int as n from ${t}`)).rows[0] as { n: number })
    .n;
const callImport = (payload: unknown) =>
  pg.query("select public.import_excel_data($1::jsonb) as r", [JSON.stringify(payload)]);

beforeAll(async () => {
  pg = await createMigratedDb();
  // the import function lives in its own (temporary) migration
  await pg.exec(readFileSync("supabase/migrations/20261214000005_import_function.sql", "utf8"));
});
afterAll(async () => pg.close());

describe("import_excel_data (one-off Excel import)", () => {
  it("imports lists, products, recipes, aerosol link and lines in Excel order", async () => {
    // the ze aerosol grade must exist for the link
    const p = parsed();
    p.input.products = p.input.products.map((x) => x);
    const res = await callImport(buildImportPayload(p));
    expect((res.rows[0] as { r: Record<string, number> }).r).toMatchObject({
      companies: 3,
      products: p.input.products.length,
      purchases: 3,
      sales: 3,
    });
    expect(await count("purchases")).toBe(3);
    const link = await pg.query<{ a: string }>(
      "select a.name as a from products p join products a on a.id = p.aerosol_grade_product_id where p.name = 'R-1234ze'",
    );
    expect(link.rows[0]?.a).toBe("R-1234ze (A)");
    const mix = await pg.query<{ share: string; c: string }>(
      "select c.name as c, rc.share from recipe_components rc join products p on p.id = rc.product_id join products c on c.id = rc.component_product_id where p.name = 'MIX' order by c.name",
    );
    expect(mix.rows.map((r) => r.c)).toEqual(["R-1234ze", "R-134a", "R-143a"]);
    const order = await pg.query<{ type: string; qty: string | null }>(
      "select type, qty from purchases order by created_at",
    );
    expect(order.rows.map((r) => r.type)).toEqual(["Opening", "Opening", "Purchase"]); // Excel order kept
    const eu = await pg.query<{ e: Record<string, number> }>(
      "select eu_pct_by_component as e from sales order by created_at limit 1",
    );
    expect(eu.rows[0]!.e).toEqual({ "R-134a": 0.25 });
    const s = (
      await pg.query<{ opening_date: Date; pipeline_threshold: string }>("select * from settings")
    ).rows[0]!;
    expect(Number(s.pipeline_threshold)).toBe(0.6);
  });

  it("refuses to run again on a database that already has data", async () => {
    await expect(callImport(buildImportPayload(parsed()))).rejects.toThrow(/already contain data/);
    expect(await count("purchases")).toBe(3);
  });

  it("with reset it replaces the data", async () => {
    await callImport(buildImportPayload(parsed({ purchases: [purchase()] }), true));
    expect(await count("purchases")).toBe(1);
    expect(await count("sales")).toBe(3);
  });

  it("is atomic: a line with an unknown product aborts everything", async () => {
    const bad = parsed({ purchases: [purchase(), purchase({ product: "NOPE" })] });
    expect(findUnresolved(bad).map((u) => u.value)).toContain("NOPE");
    await expect(callImport(buildImportPayload(bad, true))).rejects.toThrow(/Purchases: 1 of 2/);
    // the reset inside the failed call was rolled back too
    expect(await count("purchases")).toBe(1);
    expect(await count("sales")).toBe(3);
    expect(await count("products")).toBe(BASE_INPUT.products.length);
  });

  it("only the service role can execute it", async () => {
    await pg.exec("begin");
    await pg.exec("set local role authenticated");
    await expect(pg.query("select public.import_excel_data('{}'::jsonb)")).rejects.toThrow(
      /permission denied/,
    );
    await pg.exec("rollback");
    await pg.exec("begin");
    await pg.exec("set local role anon");
    await expect(pg.query("select public.import_excel_data('{}'::jsonb)")).rejects.toThrow(
      /permission denied/,
    );
    await pg.exec("rollback");
  });
});

describe("findUnresolved", () => {
  it("reports names missing from the lists with the number of lines", () => {
    const p = parsed({
      sales: [sale({ customer: "Ghost" }), sale({ customer: "Ghost" }), sale({ status: "Weird" })],
    });
    const u = findUnresolved(p);
    expect(u).toContainEqual({ kind: "company", value: "Ghost", lines: 2 });
    expect(u).toContainEqual({ kind: "status", value: "Weird", lines: 1 });
  });
  it("finds nothing when all names resolve", () => {
    expect(findUnresolved(parsed())).toEqual([]);
  });
});

describe.skipIf(!hasGoldenData)(
  "import of the real Excel into a scratch Postgres (dry run before production)",
  () => {
    it("loads every row, accepts all constraints and keeps the totals", async () => {
      const p = await parsedWorkbook();
      expect(findUnresolved(p)).toEqual([]);
      const db = await createMigratedDb();
      await db.exec(readFileSync("supabase/migrations/20261214000005_import_function.sql", "utf8"));
      const res = await db.query("select public.import_excel_data($1::jsonb) as r", [
        JSON.stringify(buildImportPayload(p)),
      ]);
      expect((res.rows[0] as { r: Record<string, number> }).r).toEqual({
        companies: 352,
        products: 66,
        recipe_components: p.input.products.reduce((a, x) => a + Object.keys(x.recipe).length, 0),
        purchases: 240,
        sales: 7091,
      });
      const one = async (sql: string) =>
        Number(((await db.query<{ v: string }>(sql)).rows[0] as { v: string }).v);
      expect(
        await one(
          "select count(*) as v from purchases where type = 'Opening' and delivery_date = '2027-01-01' and qty = 0",
        ),
      ).toBe(17);
      expect(await one("select count(*) as v from purchases where type = 'Purchase'")).toBe(221);
      const sumQty = p.input.sales.reduce((a, l) => a + (l.qty ?? 0), 0);
      expect(await one("select sum(qty) as v from sales")).toBeCloseTo(sumQty, 6);
      const sumAmount = p.input.sales.reduce((a, l) => a + (l.qty ?? 0) * (l.price ?? 0), 0);
      expect(await one("select sum(qty * coalesce(price, 0)) as v from sales")).toBeCloseTo(
        sumAmount,
        2,
      );
      expect(await one("select count(*) as v from sales where notes ~ '^[0-9]+$'")).toBe(3347); // numeric notes kept as text
      expect(
        await one("select count(*) as v from products where aerosol_grade_product_id is not null"),
      ).toBe(1);
      await db.close();
    });
  },
);
