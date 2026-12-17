import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * Real Postgres (PGlite, WASM) with a minimal imitation of the Supabase platform:
 * roles anon / authenticated / service_role, the `auth` schema (users, uid()) and the default
 * grants Supabase applies to the public schema. The project's real migrations run on top of it.
 */
const BOOTSTRAP = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export type Role = "admin" | "compras" | "comercial" | "consulta" | "cotizador";

export interface Db {
  pg: PGlite;
  users: Record<Role | "inactive", string>;
  /** Runs `fn` as an authenticated user (RLS applies); everything is rolled back afterwards. */
  asUser<T>(userId: string, fn: (q: Q) => Promise<T>): Promise<T>;
  /** Runs `fn` as the anonymous role. */
  asAnon<T>(fn: (q: Q) => Promise<T>): Promise<T>;
}

export type Q = (
  sql: string,
  params?: unknown[],
) => Promise<{ rows: Record<string, unknown>[]; affectedRows?: number }>;

/** Empty database with the Supabase imitation and every migration applied. */
export async function createMigratedDb(): Promise<PGlite> {
  const pg = new PGlite();
  await pg.exec(BOOTSTRAP);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const f of readdirSync(dir)
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    await pg.exec(readFileSync(join(dir, f), "utf8"));
  }
  return pg;
}

export async function createDb(): Promise<Db> {
  const pg = await createMigratedDb();

  const mk = async (role: string, active = true) => {
    const { rows } = await pg.query<{ id: string }>(
      "insert into auth.users (email, raw_app_meta_data) values ($1, $2) returning id",
      [`${role}@test.local`, JSON.stringify({ role })],
    );
    const id = rows[0]!.id;
    if (!active) await pg.query("update public.profiles set active = false where id = $1", [id]);
    return id;
  };
  const users = {
    admin: await mk("admin"),
    compras: await mk("compras"),
    comercial: await mk("comercial"),
    consulta: await mk("consulta"),
    cotizador: await mk("cotizador"),
    inactive: await mk("admin", false),
  };

  const run = async <T>(
    role: "authenticated" | "anon",
    claims: object | null,
    fn: (q: Q) => Promise<T>,
  ): Promise<T> => {
    await pg.exec("begin");
    try {
      await pg.exec(`set local role ${role}`);
      if (claims)
        await pg.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify(claims),
        ]);
      const q: Q = (sql, params) => pg.query(sql, params) as ReturnType<Q>;
      return await fn(q);
    } finally {
      await pg.exec("rollback");
    }
  };

  return {
    pg,
    users,
    asUser: (id, fn) => run("authenticated", { sub: id, role: "authenticated" }, fn),
    asAnon: (fn) => run("anon", null, fn),
  };
}
