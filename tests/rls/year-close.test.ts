import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

let db: Db;
let product: string;
const u = (r: keyof Db["users"]) => db.users[r];

beforeAll(async () => {
  db = await createDb();
  product = (
    await db.pg.query<{ id: string }>(
      "insert into products (name, category, is_stock) values ('R-134a','HFC',true) returning id",
    )
  ).rows[0]!.id;
});
afterAll(async () => db.pg.close());

const lines = () =>
  JSON.stringify([
    { product_id: product, origin: "EU", qty: 1500, price: 5.5 },
    { product_id: product, origin: "CN", qty: 0, price: null },
  ]);

const close = (user: string, quota: number | null = 123456) =>
  db.asUser(user, async (q) => {
    const id = (
      await q("select public.close_year($1::jsonb, $2, $3::jsonb) as id", [
        lines(),
        quota,
        JSON.stringify({ note: "test" }),
      ])
    ).rows[0]!.id as string;
    return id;
  });

describe("close_year / undo_year_close", () => {
  it("admin closes: new Opening lines, opening date +1 year, quota and snapshot", async () => {
    const out = await db.asUser(u("admin"), async (q) => {
      const before = (await q("select opening_date::text d from settings")).rows[0]!.d;
      const id = (await q("select public.close_year($1::jsonb, 777, '{}'::jsonb) as id", [lines()]))
        .rows[0]!.id;
      return {
        before,
        after: (await q("select opening_date::text d from settings")).rows[0]!.d,
        openings: (
          await q(
            "select qty::float qty, origin::text origin, delivery_date::text d, source from purchases where type = 'Opening' and source = 'Year close' order by origin",
          )
        ).rows,
        quota: (await q("select quota_tco2eq::float x from quotas where year = 2028")).rows[0],
        close: (
          await q(
            "select year, opening_date_before::text b, opening_date_after::text a, jsonb_array_length(snapshot->'opening_line_ids') n from year_closes where id = $1",
            [id],
          )
        ).rows[0],
      };
    });
    expect(out.before).toBe("2027-01-01");
    expect(out.after).toBe("2028-01-01");
    expect(out.openings).toEqual([
      { qty: 0, origin: "CN", d: "2028-01-01", source: "Year close" },
      { qty: 1500, origin: "EU", d: "2028-01-01", source: "Year close" },
    ]);
    expect(out.quota).toEqual({ x: 777 });
    expect(out.close).toEqual({ year: 2027, b: "2027-01-01", a: "2028-01-01", n: 2 });
  });

  it("only admins can close the year", async () => {
    for (const r of ["compras", "comercial", "consulta"] as const)
      await expect(close(u(r))).rejects.toThrow(/Only an admin|row-level security/i);
  });

  it("refuses to close when Opening lines of the new year already exist", async () => {
    await db.pg.query(
      "insert into purchases (type, product_id, qty, delivery_date) values ('Opening', $1, 1, '2028-01-01')",
      [product],
    );
    await expect(close(u("admin"))).rejects.toThrow(/openings already exist/);
    await db.pg.query("delete from purchases where delivery_date = '2028-01-01'");
  });

  it("undo restores the opening date, deletes the created Openings and restores the quota", async () => {
    const out = await db.asUser(u("admin"), async (q) => {
      await q("update quotas set quota_tco2eq = 50 where year = 2028");
      const id = (await q("select public.close_year($1::jsonb, 999, '{}'::jsonb) as id", [lines()]))
        .rows[0]!.id;
      await q("select public.undo_year_close($1)", [id]);
      return {
        date: (await q("select opening_date::text d from settings")).rows[0]!.d,
        openings: (await q("select count(*)::int n from purchases where source = 'Year close'"))
          .rows[0]!.n,
        quota: (await q("select quota_tco2eq::float x from quotas where year = 2028")).rows[0],
        undone: (await q("select undone_at is not null u from year_closes where id = $1", [id]))
          .rows[0]!.u,
      };
    });
    expect(out).toEqual({ date: "2027-01-01", openings: 0, quota: { x: 50 }, undone: true });
  });

  it("undo puts an empty quota back to empty; a quota row that did not exist is removed", async () => {
    const out = await db.asUser(u("admin"), async (q) => {
      const id = (await q("select public.close_year($1::jsonb, 10, '{}'::jsonb) as id", [lines()]))
        .rows[0]!.id;
      await q("select public.undo_year_close($1)", [id]);
      const empty = (await q("select quota_tco2eq x from quotas where year = 2028")).rows[0];
      await q("delete from quotas where year = 2028");
      const id2 = (await q("select public.close_year($1::jsonb, 10, '{}'::jsonb) as id", [lines()]))
        .rows[0]!.id;
      await q("select public.undo_year_close($1)", [id2]);
      const gone = (await q("select count(*)::int n from quotas where year = 2028")).rows[0]!.n;
      return { empty, gone };
    });
    expect(out).toEqual({ empty: { x: null }, gone: 0 });
  });

  it("undo is refused once movements were created in the new year", async () => {
    await expect(
      db.asUser(u("admin"), async (q) => {
        const id = (
          await q("select public.close_year($1::jsonb, null, '{}'::jsonb) as id", [lines()])
        ).rows[0]!.id;
        await q(
          "insert into sales (type, product_id, qty, date, created_at) values ('Sale', $1, 5, '2028-02-01', now() + interval '1 minute')",
          [product],
        );
        await q("select public.undo_year_close($1)", [id]);
      }),
    ).rejects.toThrow(/movements exist/);
  });

  it("lines that already existed in the new year (forecasts) do not block the undo", async () => {
    await db.pg.query(
      "insert into sales (type, product_id, qty, date, created_at) values ('Sale', $1, 5, '2028-02-01', now() - interval '1 day')",
      [product],
    );
    await db.asUser(u("admin"), async (q) => {
      const id = (
        await q("select public.close_year($1::jsonb, null, '{}'::jsonb) as id", [lines()])
      ).rows[0]!.id;
      await q("select public.undo_year_close($1)", [id]);
    });
    await db.pg.query("delete from sales where date = '2028-02-01'");
  });

  it("only the latest close can be undone, and only once", async () => {
    await expect(
      db.asUser(u("admin"), async (q) => {
        const first = (
          await q("select public.close_year($1::jsonb, null, '{}'::jsonb) as id", [lines()])
        ).rows[0]!.id;
        // simulate a later close (another year) created afterwards
        await q(
          "insert into year_closes (year, opening_date_before, opening_date_after, snapshot, created_at) values (2028, '2028-01-01', '2029-01-01', '{}', now() + interval '1 minute')",
        );
        await q("select public.undo_year_close($1)", [first]);
      }),
    ).rejects.toThrow(/not the latest/);
    await expect(
      db.asUser(u("admin"), async (q) => {
        const id = (
          await q("select public.close_year($1::jsonb, null, '{}'::jsonb) as id", [lines()])
        ).rows[0]!.id;
        await q("select public.undo_year_close($1)", [id]);
        await q("select public.undo_year_close($1)", [id]);
      }),
    ).rejects.toThrow(/not undoable/);
  });

  it("non-admins cannot undo", async () => {
    await expect(
      db.asUser(u("compras"), (q) =>
        q("select public.undo_year_close($1)", ["00000000-0000-0000-0000-000000000000"]),
      ),
    ).rejects.toThrow(/Only an admin/);
  });
});

describe("data_version (cache key of the engine data)", () => {
  const version = (user: string, mutate?: string) =>
    db.asUser(user, async (q) => {
      const a = (await q("select public.data_version() as v")).rows[0]!.v as string;
      if (mutate) await q(mutate);
      const b = (await q("select public.data_version() as v")).rows[0]!.v as string;
      return [a, b];
    });

  it("is stable when nothing changes and available to every signed-in role", async () => {
    for (const r of ["admin", "compras", "comercial", "consulta"] as const) {
      const [a, b] = await version(u(r));
      expect(a).toBe(b);
    }
  });

  it("changes with an insert, an update and a delete of a line, and with master data", async () => {
    for (const sql of [
      `insert into sales (type, product_id, qty, date) select 'Sale', id, 1, '2027-02-01' from products limit 1`,
      `update products set gwp_ar4 = coalesce(gwp_ar4, 0) + 1`,
      `update settings set pipeline_threshold = 0.5`,
      `update quotas set quota_tco2eq = 7 where year = 2028`,
    ]) {
      const [a, b] = await version(u("admin"), sql);
      expect(a, sql).not.toBe(b);
    }
  });

  it("changes when a line is deleted", async () => {
    await db.pg.query(
      "insert into sales (type, product_id, qty, date, notes) select 'Sale', id, 1, '2027-02-01', 'dv' from products limit 1",
    );
    const [a, b] = await version(u("admin"), "delete from sales where notes = 'dv'");
    expect(a).not.toBe(b);
    await db.pg.query("delete from sales where notes = 'dv'");
  });

  it("anonymous users cannot call it", async () => {
    await expect(db.asAnon((q) => q("select public.data_version()"))).rejects.toThrow(
      /permission denied/i,
    );
  });
});
