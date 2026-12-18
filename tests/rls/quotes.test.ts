import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

/** Phase 12 – quotation tool: RLS of the new tables and confirm_quote (DOMAIN_RULES §12). */
let db: Db;
let product: string;
let customer: string;
let noMarket: string;
const u = (r: keyof Db["users"]) => db.users[r];

beforeAll(async () => {
  db = await createDb();
  product = (
    await db.pg.query<{ id: string }>(
      "insert into products (name, category, is_stock, split_eu_cn, gwp_ar4) values ('R-410A','HFC',true,true,2088) returning id",
    )
  ).rows[0]!.id;
  customer = (
    await db.pg.query<{ id: string }>(
      "insert into companies (name, role, market) values ('Cliente', 'Customer', 'EU') returning id",
    )
  ).rows[0]!.id;
  noMarket = (
    await db.pg.query<{ id: string }>(
      "insert into companies (name, role) values ('Sin mercado', 'Customer') returning id",
    )
  ).rows[0]!.id;
  const rep = (await db.pg.query<{ id: string }>("select id from reps where code = 'FM'")).rows[0]!
    .id;
  await db.pg.query("update profiles set rep_id = $1 where id = $2", [rep, u("comercial")]);
});
afterAll(async () => db.pg.close());

const header = (company = customer) =>
  JSON.stringify({
    company_id: company,
    language: "en",
    incoterm: "DAP",
    place: "Milano",
    expected_date: "2027-03-15",
    notes: "test",
    freight_eur: 30,
    terms: "  Pago a 60 días.\nPortes según oferta.  ",
  });
const lines = () =>
  JSON.stringify([
    {
      product_id: product,
      format_code: "BOTTLE_H",
      qty: 2080,
      packages: 208,
      kg_per_package: 10,
      base_price: 30,
      pass_fee: true,
      fee_kg: 6.264,
      charge_igf: true,
      igf_kg: 31.32,
      price: 36.264,
      cost_kg: 19,
      royalty: 0,
      containers: 1,
      cost_per_container: 500,
      cn_split: { "R-410A": 0.1 },
      eu_pct: { "R-410A": 0.9 },
      profit_kg: 11.5,
      tco2eq: 434.3,
      profit_cn: 3925,
    },
  ]);

describe("quote tables – RLS", () => {
  it("everybody active reads; anon reads nothing", async () => {
    for (const r of ["admin", "compras", "comercial", "consulta"] as const) {
      const n = await db.asUser(
        u(r),
        async (q) => (await q("select * from packaging_formats")).rows,
      );
      expect(n.map((f) => String(f.code)).sort()).toEqual([
        "BOTTLE_H",
        "BOTTLE_V",
        "CYL12",
        "CYL27",
        "CYL61",
        "ISO",
        "ISO_HALF",
      ]);
    }
    await expect(db.asAnon((q) => q("select * from quote_costs"))).rejects.toThrow();
    const inactive = await db.asUser(
      u("inactive"),
      async (q) => (await q("select * from packaging_formats")).rows,
    );
    expect(inactive).toEqual([]);
  });

  it("quote costs and packaging formats: admin only", async () => {
    const write = (user: string) =>
      db.asUser(user, async (q) => {
        await q(
          "insert into quote_costs (product_id, cost_eu, cost_cn, default_cn_pct) values ($1, 20, 10, 0.1)",
          [product],
        );
        return (await q("select cost_eu::float c, updated_by from quote_costs")).rows[0];
      });
    expect(await write(u("admin"))).toEqual({ c: 20, updated_by: u("admin") });
    for (const r of ["compras", "comercial", "consulta"] as const)
      await expect(write(u(r))).rejects.toThrow(/row-level security/);
    await expect(
      db.asUser(u("comercial"), (q) =>
        q("insert into packaging_formats (code, label_es, label_en) values ('X','x','x')"),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("quotes: admin and comercial insert; compras and consulta cannot", async () => {
    const ins = (user: string) =>
      db.asUser(user, (q) =>
        q(
          "insert into quotes (number, company_id, expected_date) values ('Q-T-1', $1, '2027-01-01')",
          [customer],
        ),
      );
    await expect(ins(u("admin"))).resolves.toBeTruthy();
    await expect(ins(u("comercial"))).resolves.toBeTruthy();
    for (const r of ["compras", "consulta"] as const)
      await expect(ins(u(r))).rejects.toThrow(/row-level security/);
  });
});

describe("confirm_quote", () => {
  it("comercial confirms: quote numbered, one Quotation sale per line with the customer's market and the rep", async () => {
    const out = await db.asUser(u("comercial"), async (q) => {
      const res = (
        await q("select public.confirm_quote($1::jsonb, $2::jsonb) as r", [header(), lines()])
      ).rows[0]!.r as { id: string; number: string };
      const second = (
        await q("select public.confirm_quote($1::jsonb, $2::jsonb) as r", [header(), lines()])
      ).rows[0]!.r as { number: string };
      const sale = (
        await q(
          `select s.type::text, s.status, s.market, s.price::float price, s.qty::float qty, s.date::text date,
                  s.incoterm, s.notes, s.eu_pct_by_component eu, r.code rep, s.created_by
           from quote_lines l join sales s on s.id = l.sale_id join reps r on r.id = s.rep_id
           where l.quote_id = $1`,
          [res.id],
        )
      ).rows;
      const line = (
        await q(
          `select l.position, l.format_code, l.base_price::float b, l.pass_fee, l.cn_split, l.qty::float qty,
                  l.packages::float packages, l.kg_per_package::float kgpp, l.charge_igf, l.igf_kg::float igf,
                  q.freight_eur::float freight, q.terms
           from quote_lines l join quotes q on q.id = l.quote_id where l.quote_id = $1`,
          [res.id],
        )
      ).rows;
      return { res, second, sale, line };
    });
    expect(out.res.number).toBe("Q-2027-0001");
    expect(out.second.number).toBe("Q-2027-0002");
    expect(out.sale).toEqual([
      {
        type: "Sale",
        status: "Quotation",
        market: "EU",
        price: 36.264,
        qty: 2080,
        date: "2027-03-15",
        incoterm: "DAP",
        notes: "Oferta Q-2027-0001",
        eu: { "R-410A": 0.9 },
        rep: "FM",
        created_by: u("comercial"),
      },
    ]);
    expect(out.line).toEqual([
      {
        position: 1,
        format_code: "BOTTLE_H",
        b: 30,
        pass_fee: true,
        cn_split: { "R-410A": 0.1 },
        qty: 2080,
        packages: 208,
        kgpp: 10,
        charge_igf: true,
        igf: 31.32,
        freight: 30,
        terms: "Pago a 60 días.\nPortes según oferta.",
      },
    ]);
  });

  it("compras and consulta cannot confirm", async () => {
    for (const r of ["compras", "consulta"] as const)
      await expect(
        db.asUser(u(r), (q) =>
          q("select public.confirm_quote($1::jsonb, $2::jsonb)", [header(), lines()]),
        ),
      ).rejects.toThrow(/Only admin, comercial or cotizador/);
  });

  it("refuses a customer without market and an empty offer", async () => {
    await expect(
      db.asUser(u("admin"), (q) =>
        q("select public.confirm_quote($1::jsonb, $2::jsonb)", [header(noMarket), lines()]),
      ),
    ).rejects.toThrow(/customer without market/);
    await expect(
      db.asUser(u("admin"), (q) =>
        q("select public.confirm_quote($1::jsonb, '[]'::jsonb)", [header()]),
      ),
    ).rejects.toThrow(/no lines/);
  });
});
