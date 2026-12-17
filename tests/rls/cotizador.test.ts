import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

/** Role `cotizador`: builds and confirms offers, reads no business data, manages only their account. */
let db: Db;
let product: string;
let customer: string;
const u = (r: keyof Db["users"]) => db.users[r];

beforeAll(async () => {
  db = await createDb();
  product = (
    await db.pg.query<{ id: string }>(
      "insert into products (name, category, is_stock, split_eu_cn, gwp_ar4, std_cost_eur_kg) values ('R-410A','HFC',true,true,2088, 12) returning id",
    )
  ).rows[0]!.id;
  customer = (
    await db.pg.query<{ id: string }>(
      "insert into companies (name, role, market) values ('Cliente', 'Customer', 'EU') returning id",
    )
  ).rows[0]!.id;
  await db.pg.query(
    "insert into companies (name, role, market) values ('Proveedor', 'Supplier', 'EU')",
  );
  await db.pg.query("insert into quote_costs (product_id, cost_eu, cost_cn) values ($1, 20, 10)", [
    product,
  ]);
  await db.pg.query(
    "insert into purchases (type, product_id, qty, delivery_date) values ('Opening', $1, 1000, '2027-01-01')",
    [product],
  );
});
afterAll(async () => db.pg.close());

const header = () =>
  JSON.stringify({
    company_id: customer,
    language: "es",
    incoterm: "EXW",
    place: "Avinyó",
    expected_date: "2027-03-15",
    notes: null,
  });
const lines = () =>
  JSON.stringify([
    {
      product_id: product,
      format_code: "ISO",
      qty: 1000,
      base_price: 30,
      pass_fee: true,
      fee_kg: 6.264,
      price: 30,
      cost_kg: 20,
      royalty: 0,
      containers: 0,
      cost_per_container: 0,
      cn_split: {},
      eu_pct: { "R-410A": 1 },
      aerosol_pct: null,
      profit_kg: 10,
      tco2eq: 0,
      profit_cn: 0,
    },
  ]);

describe("role cotizador – reads", () => {
  it("reads none of the business tables directly", async () => {
    for (const t of [
      "purchases",
      "sales",
      "quote_costs",
      "quotes",
      "quote_lines",
      "companies",
      "products",
      "recipe_components",
      "packaging_formats",
      "incoterms",
      "settings",
      "quotas",
      "reps",
    ]) {
      const rows = await db.asUser(
        u("cotizador"),
        async (q) => (await q(`select * from ${t}`)).rows,
      );
      expect(rows, t).toEqual([]);
    }
  });

  it("reads only their own profile; the others still read everybody's", async () => {
    const own = await db.asUser(
      u("cotizador"),
      async (q) => (await q("select id, role::text r from profiles")).rows,
    );
    expect(own).toEqual([{ id: u("cotizador"), r: "cotizador" }]);
    const all = await db.asUser(
      u("consulta"),
      async (q) => (await q("select id from profiles")).rows,
    );
    expect(all.length).toBeGreaterThan(4);
  });

  it("the other roles keep reading the business data", async () => {
    for (const r of ["admin", "compras", "comercial", "consulta"] as const) {
      const n = await db.asUser(u(r), async (q) =>
        Number((await q("select count(*) n from quote_costs")).rows[0]!.n),
      );
      expect(n, r).toBe(1);
    }
  });
});

describe("role cotizador – writes", () => {
  it("cannot write any table directly", async () => {
    const cases: Array<[string, unknown[]]> = [
      [
        "insert into quotes (number, company_id, expected_date) values ('Q-X', $1, '2027-01-01')",
        [customer],
      ],
      [
        "insert into sales (type, date, product_id, qty, market, status) values ('Sale','2027-01-01', $1, 1, 'EU', 'Quotation')",
        [product],
      ],
      ["insert into companies (name, role) values ('Nueva', 'Customer')", []],
    ];
    for (const [sql, params] of cases)
      await expect(
        db.asUser(u("cotizador"), (q) => q(sql, params)),
        sql,
      ).rejects.toThrow(/row-level security|violates/);
    // the rows they cannot see cannot be updated or deleted either
    const upd = await db.asUser(u("cotizador"), (q) => q("update sales set notes = 'x'"));
    expect(upd.affectedRows ?? 0).toBe(0);
    const del = await db.asUser(u("cotizador"), (q) => q("delete from companies"));
    expect(del.affectedRows ?? 0).toBe(0);
  });

  it("confirms an offer through confirm_quote: numbered, with its Quotation sale", async () => {
    const out = await db.asUser(u("cotizador"), async (q) => {
      const res = (
        await q("select public.confirm_quote($1::jsonb, $2::jsonb) as r", [header(), lines()])
      ).rows[0]!.r as { id: string; number: string };
      // inspect what was written with full rights (the cotizador cannot read it back)
      await q("reset role");
      const sale = (
        await q(
          `select s.status, s.created_by, s.price::float price from quote_lines l
             join sales s on s.id = l.sale_id where l.quote_id = $1`,
          [res.id],
        )
      ).rows;
      const quote = (await q("select created_by from quotes where id = $1", [res.id])).rows[0];
      return { res, sale, quote };
    });
    expect(out.res.number).toMatch(/^Q-2027-\d{4}$/);
    expect(out.sale).toEqual([{ status: "Quotation", created_by: u("cotizador"), price: 30 }]);
    expect(out.quote).toEqual({ created_by: u("cotizador") });
  });

  it("an inactive user and anon cannot confirm", async () => {
    await expect(
      db.asUser(u("inactive"), (q) =>
        q("select public.confirm_quote($1::jsonb, $2::jsonb)", [header(), lines()]),
      ),
    ).rejects.toThrow(/Only admin, comercial or cotizador/);
    await expect(
      db.asAnon((q) => q("select public.confirm_quote($1::jsonb, $2::jsonb)", [header(), lines()])),
    ).rejects.toThrow();
  });

  it("manages their own account (name, language) but cannot change their role or others", async () => {
    const own = await db.asUser(u("cotizador"), (q) =>
      q("update profiles set full_name = 'Yo', locale = 'en' where id = $1", [u("cotizador")]),
    );
    expect(own.affectedRows).toBe(1);
    await expect(
      db.asUser(u("cotizador"), (q) =>
        q("update profiles set role = 'admin' where id = $1", [u("cotizador")]),
      ),
    ).rejects.toThrow(/Only an admin/);
    const other = await db.asUser(u("cotizador"), (q) =>
      q("update profiles set full_name = 'Otro' where id = $1", [u("consulta")]),
    );
    expect(other.affectedRows ?? 0).toBe(0);
  });
});
