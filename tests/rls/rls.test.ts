import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db, type Q, type Role } from "./harness";

let db: Db;
const ids: Record<string, string> = {};

beforeAll(async () => {
  db = await createDb();
  const { pg } = db;
  const one = async (sql: string, params: unknown[] = []) =>
    ((await pg.query<{ id: string }>(sql, params)).rows[0] as { id: string }).id;
  ids.product = await one(
    "insert into products (name, category, is_stock) values ('R-134a','HFC',true) returning id",
  );
  ids.component = await one(
    "insert into products (name, category) values ('R-143a','HFC') returning id",
  );
  ids.company = await one("insert into companies (name, role) values ('ACME','Both') returning id");
  const purchase = (type: string, qty = 10) =>
    one(
      "insert into purchases (type, product_id, qty, delivery_date) values ($1, $2, $3, '2027-01-01') returning id",
      [type, ids.product, qty],
    );
  ids.pPurchase = await purchase("Purchase");
  ids.pOpening = await purchase("Opening");
  ids.pAdjustment = await purchase("Adjustment");
  const sale = (type: string) =>
    one(
      "insert into sales (type, product_id, qty, date) values ($1, $2, 5, '2027-01-01') returning id",
      [type, ids.product],
    );
  ids.sSale = await sale("Sale");
  ids.sAdjustment = await sale("Adjustment");
});
afterAll(async () => db.pg.close());

/** Insert/update/delete allowed? Inserts raise on RLS violation; update/delete silently touch 0 rows. */
async function allowed(user: string, sql: string, params: unknown[] = []): Promise<boolean> {
  try {
    return await db.asUser(user, async (q) => ((await q(sql, params)).affectedRows ?? 0) > 0);
  } catch (e) {
    if (/row-level security|permission denied|Only an admin/i.test(String(e))) return false;
    throw e;
  }
}
const u = (role: Role) => db.users[role];

describe("RLS is enabled on every table and anon has no access", () => {
  it("all public tables have row level security", async () => {
    const { rows } = await db.pg.query<{ relname: string; relrowsecurity: boolean }>(
      "select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'",
    );
    expect(rows.length).toBe(17); // + quote_costs, packaging_formats, quotes, quote_lines (phase 12)
    expect(rows.filter((r) => !r.relrowsecurity).map((r) => r.relname)).toEqual([]);
  });

  it("anon cannot read any table", async () => {
    const { rows } = await db.pg.query<{ relname: string }>(
      "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'",
    );
    for (const { relname } of rows) {
      await expect(db.asAnon((q) => q(`select * from public.${relname} limit 1`))).rejects.toThrow(
        /permission denied/i,
      );
    }
  });
});

describe("read access", () => {
  it("every role sees all data", async () => {
    for (const role of ["admin", "compras", "comercial", "consulta"] as const) {
      const n = await db.asUser(u(role), async (q) => ({
        purchases: (await q("select count(*)::int as n from purchases")).rows[0]!.n,
        sales: (await q("select count(*)::int as n from sales")).rows[0]!.n,
        products: (await q("select count(*)::int as n from products")).rows[0]!.n,
        profiles: (await q("select count(*)::int as n from profiles")).rows[0]!.n,
      }));
      expect(n, role).toEqual({ purchases: 3, sales: 2, products: 2, profiles: 6 });
    }
  });

  it("an inactive user sees nothing", async () => {
    const n = await db.asUser(
      db.users.inactive,
      async (q) => (await q("select count(*)::int as n from purchases")).rows[0]!.n,
    );
    expect(n).toBe(0);
  });
});

describe("purchases write matrix", () => {
  const cases: Array<[Role, string, boolean]> = [
    ["admin", "Purchase", true],
    ["admin", "Opening", true],
    ["admin", "Adjustment", true],
    ["compras", "Purchase", true],
    ["compras", "Opening", false],
    ["compras", "Adjustment", true],
    ["comercial", "Purchase", false],
    ["comercial", "Opening", false],
    ["comercial", "Adjustment", false],
    ["consulta", "Purchase", false],
    ["consulta", "Opening", false],
    ["consulta", "Adjustment", false],
  ];
  it.each(cases)("%s insert %s → %s", async (role, type, ok) => {
    expect(
      await allowed(u(role), "insert into purchases (type, product_id, qty) values ($1, $2, 1)", [
        type,
        ids.product,
      ]),
    ).toBe(ok);
  });
  it.each(cases)("%s update existing %s → %s", async (role, type, ok) => {
    const id = { Purchase: ids.pPurchase, Opening: ids.pOpening, Adjustment: ids.pAdjustment }[
      type
    ];
    expect(await allowed(u(role), "update purchases set notes = 'x' where id = $1", [id])).toBe(ok);
  });
  it.each(cases)("%s delete existing %s → %s", async (role, type, ok) => {
    const id = { Purchase: ids.pPurchase, Opening: ids.pOpening, Adjustment: ids.pAdjustment }[
      type
    ];
    expect(await allowed(u(role), "delete from purchases where id = $1", [id])).toBe(ok);
  });
  it("compras cannot turn a Purchase into an Opening", async () => {
    expect(
      await allowed(u("compras"), "update purchases set type = 'Opening' where id = $1", [
        ids.pPurchase,
      ]),
    ).toBe(false);
  });
});

describe("sales write matrix", () => {
  const cases: Array<[Role, string, boolean]> = [
    ["admin", "Sale", true],
    ["admin", "Adjustment", true],
    ["comercial", "Sale", true],
    ["comercial", "Adjustment", false],
    ["compras", "Sale", false],
    ["compras", "Adjustment", true],
    ["consulta", "Sale", false],
    ["consulta", "Adjustment", false],
  ];
  it.each(cases)("%s insert %s → %s", async (role, type, ok) => {
    expect(
      await allowed(u(role), "insert into sales (type, product_id, qty) values ($1, $2, 1)", [
        type,
        ids.product,
      ]),
    ).toBe(ok);
  });
  it.each(cases)("%s update/delete existing %s → %s", async (role, type, ok) => {
    const id = type === "Sale" ? ids.sSale : ids.sAdjustment;
    expect(await allowed(u(role), "update sales set notes = 'x' where id = $1", [id])).toBe(ok);
    expect(await allowed(u(role), "delete from sales where id = $1", [id])).toBe(ok);
  });
  it("comercial cannot turn a Sale into an Adjustment", async () => {
    expect(
      await allowed(u("comercial"), "update sales set type = 'Adjustment' where id = $1", [
        ids.sSale,
      ]),
    ).toBe(false);
  });
});

describe("companies", () => {
  it.each([
    ["admin", true],
    ["compras", true],
    ["comercial", true],
    ["consulta", false],
  ] as const)("%s insert/update/delete → %s", async (role, ok) => {
    expect(await allowed(u(role), "insert into companies (name) values ('New Co')")).toBe(ok);
    expect(
      await allowed(u(role), "update companies set role = 'Customer' where id = $1", [ids.company]),
    ).toBe(ok);
    expect(await allowed(u(role), "delete from companies where id = $1", [ids.company])).toBe(ok);
  });
});

describe("admin-only tables", () => {
  const writes: Array<[string, string]> = [
    ["products", "insert into products (name, category) values ('X','HFC')"],
    ["products", "update products set gwp_ar4 = 1"],
    [
      "recipe_components",
      "insert into recipe_components (product_id, component_product_id, share) values ($P, $C, 0.5)",
    ],
    ["statuses", "insert into statuses (name, basis, probability) values ('X','Pipeline',0.5)"],
    ["statuses", "update statuses set probability = 0.5 where name = 'Request'"],
    ["markets", "insert into markets (name, channel) values ('X','Distribution')"],
    ["reps", "insert into reps (code) values ('ZZ')"],
    ["incoterms", "insert into incoterms (code) values ('ZZZ')"],
    ["settings", "update settings set pipeline_threshold = 0.5"],
    ["quotas", "update quotas set quota_tco2eq = 10 where year = 2026"],
    [
      "year_closes",
      "insert into year_closes (year, opening_date_before, opening_date_after, snapshot) values (2027, '2027-01-01', '2028-01-01', '{}')",
    ],
  ];
  it.each(writes)("only admin can write %s: %s", async (_table, sql) => {
    const s = sql.replace("$P", `'${ids.product}'`).replace("$C", `'${ids.component}'`);
    expect(await allowed(u("admin"), s)).toBe(true);
    for (const role of ["compras", "comercial", "consulta"] as const)
      expect(await allowed(u(role), s), role).toBe(false);
  });

  it("the e-mail alert tables and the opt-in column no longer exist", async () => {
    const t = await db.pg.query<{ n: number }>(
      "select count(*)::int as n from information_schema.tables where table_schema='public' and table_name in ('alert_log','stock_alert_state')",
    );
    const c = await db.pg.query<{ n: number }>(
      "select count(*)::int as n from information_schema.columns where table_name='profiles' and column_name='alerts_opt_in'",
    );
    expect(t.rows[0]!.n + c.rows[0]!.n).toBe(0);
  });
});

describe("profiles", () => {
  it("a user can change their own locale and name but not their role", async () => {
    for (const role of ["compras", "comercial", "consulta"] as const) {
      expect(
        await allowed(
          u(role),
          "update profiles set locale = 'en', full_name = 'Me' where id = $1",
          [u(role)],
        ),
        role,
      ).toBe(true);
      expect(
        await allowed(u(role), "update profiles set role = 'admin' where id = $1", [u(role)]),
        role,
      ).toBe(false);
      expect(
        await allowed(u(role), "update profiles set active = false where id = $1", [u(role)]),
        role,
      ).toBe(false);
    }
  });
  it("a user cannot edit somebody else's profile", async () => {
    expect(
      await allowed(u("compras"), "update profiles set locale = 'en' where id = $1", [
        u("consulta"),
      ]),
    ).toBe(false);
  });
  it("admin can change roles and deactivate users", async () => {
    expect(
      await allowed(u("admin"), "update profiles set role = 'compras' where id = $1", [
        u("consulta"),
      ]),
    ).toBe(true);
    expect(
      await allowed(u("admin"), "update profiles set active = false where id = $1", [
        u("consulta"),
      ]),
    ).toBe(true);
  });
  it("an inactive admin has no privileges", async () => {
    expect(await allowed(db.users.inactive, "update settings set pipeline_threshold = 0.5")).toBe(
      false,
    );
  });
  it("non-admins cannot create or delete profiles", async () => {
    expect(await allowed(u("compras"), "delete from profiles where id = $1", [u("consulta")])).toBe(
      false,
    );
  });
});

describe("handle_new_user trigger", () => {
  it("takes the role from app_metadata and ignores user_metadata", async () => {
    const mk = async (app: object, user: object) => {
      const id = (
        (
          await db.pg.query<{ id: string }>(
            "insert into auth.users (email, raw_app_meta_data, raw_user_meta_data) values ($1,$2,$3) returning id",
            [`${Math.random()}@t.l`, JSON.stringify(app), JSON.stringify(user)],
          )
        ).rows[0] as { id: string }
      ).id;
      return (await db.pg.query<{ role: string }>("select role from profiles where id = $1", [id]))
        .rows[0]!.role;
    };
    expect(await mk({ role: "compras" }, {})).toBe("compras");
    expect(await mk({}, { role: "admin" })).toBe("consulta");
    expect(await mk({ role: "bogus" }, {})).toBe("consulta");
  });
});

describe("domain checks", () => {
  const fails = (sql: string, params: unknown[] = []) =>
    db.pg.query(sql, params).then(
      () => false,
      () => true,
    );
  it("rejects invalid values", async () => {
    await db.pg.exec("begin");
    const bad = [
      "insert into purchases (type, product_id, qty) values ('Purchase', '" +
        ids.product +
        "', null)", // qty only null for Opening
      "insert into purchases (type, product_id, qty, price) values ('Purchase', '" +
        ids.product +
        "', 1, -1)",
      "insert into purchases (type, product_id, qty, prob) values ('Purchase', '" +
        ids.product +
        "', 1, 1.5)",
      "insert into purchases (type, product_id, qty, delivery_date) values ('Purchase', '" +
        ids.product +
        "', 1, '2019-12-31')",
      "insert into sales (type, product_id, qty, aerosol_pct) values ('Sale', '" +
        ids.product +
        "', 1, 2)",
      "insert into sales (type, product_id, qty, eu_pct_by_component) values ('Sale', '" +
        ids.product +
        "', 1, '{\"R-134a\": 1.5}')",
      "insert into sales (type, product_id, qty, eu_pct_by_component) values ('Sale', '" +
        ids.product +
        "', 1, '[1]')",
      "insert into recipe_components (product_id, component_product_id, share) values ('" +
        ids.product +
        "', '" +
        ids.component +
        "', 1.2)",
      "insert into statuses (name, basis, probability) values ('Bad', 'Pipeline', 2)",
      "update settings set pipeline_threshold = 1.5",
      "update products set default_eu_pct = 2",
    ];
    for (const sql of bad) {
      await db.pg.exec("savepoint s");
      expect(await fails(sql), sql).toBe(true);
      await db.pg.exec("rollback to savepoint s");
    }
    await db.pg.exec("rollback");
  });

  it("accepts an Opening line with pending (null) qty and valid sales percentages", async () => {
    await db.pg.exec("begin");
    await db.pg.query(
      "insert into purchases (type, product_id, qty) values ('Opening', $1, null)",
      [ids.product],
    );
    await db.pg.query(
      "insert into sales (type, product_id, qty, eu_pct_by_component, aerosol_pct) values ('Sale', $1, 1, '{\"R-134a\": 0.25}', 0.4)",
      [ids.product],
    );
    await db.pg.exec("rollback");
  });

  it("a recipe over 100 % is rejected at commit", async () => {
    await db.pg.exec("begin");
    const second = (
      (
        await db.pg.query<{ id: string }>(
          "insert into products (name, category) values ('R-125','HFC') returning id",
        )
      ).rows[0] as { id: string }
    ).id;
    await db.pg.query("insert into recipe_components values ($1,$2,0.6),($1,$3,0.6)", [
      ids.product,
      ids.component,
      second,
    ]);
    await expect(db.pg.exec("commit")).rejects.toThrow(/exceeds 100/);
    await db.pg.exec("rollback");
  });

  it("a recipe of exactly 100 % is accepted", async () => {
    await db.pg.exec("begin");
    const second = (
      (
        await db.pg.query<{ id: string }>(
          "insert into products (name, category) values ('R-32','HFC') returning id",
        )
      ).rows[0] as { id: string }
    ).id;
    await db.pg.query("insert into recipe_components values ($1,$2,0.4),($1,$3,0.6)", [
      ids.product,
      ids.component,
      second,
    ]);
    await db.pg.exec("commit");
    await db.pg.exec(
      "delete from recipe_components; delete from products where name in ('R-125','R-32')",
    );
  });
});

describe("updated_at and audit columns", () => {
  it("stamps updated_at and the author", async () => {
    const before = (
      await db.pg.query<{ updated_at: string }>("select updated_at from purchases where id = $1", [
        ids.pPurchase,
      ])
    ).rows[0]!.updated_at;
    await new Promise((r) => setTimeout(r, 10));
    await db.pg.exec("begin");
    await db.pg.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: u("admin") }),
    ]);
    await db.pg.query("update purchases set notes = 'edited' where id = $1", [ids.pPurchase]);
    const after = (
      await db.pg.query<{ updated_at: string; updated_by: string }>(
        "select updated_at, updated_by from purchases where id = $1",
        [ids.pPurchase],
      )
    ).rows[0]!;
    await db.pg.exec("rollback");
    expect(new Date(after.updated_at).getTime()).toBeGreaterThan(new Date(before).getTime());
    expect(after.updated_by).toBe(u("admin"));
  });
});

describe("seed data", () => {
  it("contains the reference lists and settings", async () => {
    const n = async (t: string) =>
      (await db.pg.query<{ n: number }>(`select count(*)::int as n from ${t}`)).rows[0]!.n;
    expect(await n("statuses")).toBe(7);
    expect(await n("markets")).toBe(3);
    expect(await n("incoterms")).toBe(7);
    expect(await n("reps")).toBe(4);
    expect(await n("quotas")).toBe(18);
    const s = (
      await db.pg.query<{ opening_date: Date; pipeline_threshold: string }>(
        "select * from settings",
      )
    ).rows[0]!;
    expect(String(s.pipeline_threshold)).toBe("0.60");
    const ch = (
      await db.pg.query<{ channel: string }>("select channel from markets where name = 'ES/PT'")
    ).rows[0]!.channel;
    expect(ch).toBe("Integration");
  });

  it("migrations are idempotent for the seed (second run changes nothing)", async () => {
    const { readFileSync } = await import("node:fs");
    await db.pg.exec(
      readFileSync("supabase/migrations/20261214000003_seed_reference_data.sql", "utf8"),
    );
    expect(
      (await db.pg.query<{ n: number }>("select count(*)::int as n from statuses")).rows[0]!.n,
    ).toBe(7);
  });
});

void (null as unknown as Q);

describe("set_recipe (replaces a recipe atomically, admin only, max 100 %)", () => {
  const recipe = async (user: string, items: unknown) =>
    db.asUser(user, async (q) => {
      await q("select public.set_recipe($1, $2::jsonb)", [ids.product, JSON.stringify(items)]);
      await q("set constraints all immediate");
      return (
        await q("select count(*)::int as n from recipe_components where product_id = $1", [
          ids.product,
        ])
      ).rows[0]!.n;
    });

  it("admin replaces the recipe", async () => {
    expect(await recipe(u("admin"), [{ component_id: ids.component, share: 0.3 }])).toBe(1);
  });
  it("ignores zero shares", async () => {
    expect(await recipe(u("admin"), [{ component_id: ids.component, share: 0 }])).toBe(0);
  });
  it("rejects a recipe above 100 %", async () => {
    const second = (
      (
        await db.pg.query<{ id: string }>(
          "insert into products (name, category) values ('R-TEST2','HFC') returning id",
        )
      ).rows[0] as { id: string }
    ).id;
    await expect(
      recipe(u("admin"), [
        { component_id: ids.component, share: 0.7 },
        { component_id: second, share: 0.5 },
      ]),
    ).rejects.toThrow(/exceeds 100/);
    await db.pg.query("delete from products where id = $1", [second]);
  });
  it("only admin can change a recipe", async () => {
    for (const role of ["compras", "comercial", "consulta"] as const) {
      await expect(
        recipe(u(role), [{ component_id: ids.component, share: 0.3 }]),
        role,
      ).rejects.toThrow(/row-level security/);
    }
  });
});
