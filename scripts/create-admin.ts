/**
 * Creates the first admin (or promotes an existing user to admin).
 * Usage: npm run create-admin -- you@company.com
 * Optional: CREATE_ADMIN_PASSWORD=... (otherwise a random temporary password is generated and
 * printed once; it must be changed at the first sign-in).
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (.env.local). Runs locally only.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    console.error("Usage: npm run create-admin -- you@company.com");
    process.exit(1);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
    process.exit(1);
  }
  const supabase = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // find an existing user with that e-mail
  let existingId: string | null = null;
  for (let page = 1; !existingId; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    existingId = data.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null;
    if (data.users.length < 200) break;
  }

  if (existingId) {
    const { error } = await supabase.auth.admin.updateUserById(existingId, {
      app_metadata: { role: "admin" },
      ban_duration: "none",
    });
    if (error) throw error;
    const { error: pe } = await supabase
      .from("profiles")
      .update({ role: "admin", active: true })
      .eq("id", existingId);
    if (pe) throw pe;
    console.log(`${email} already existed: now an active admin (password unchanged).`);
    return;
  }

  const generated = !process.env.CREATE_ADMIN_PASSWORD;
  const password = process.env.CREATE_ADMIN_PASSWORD ?? randomBytes(12).toString("base64url");
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role: "admin" },
    user_metadata: { must_change_password: true },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  // the DB trigger creates every profile as 'consulta' (GoTrue sets app_metadata after the insert)
  const { error: pe } = await supabase
    .from("profiles")
    .update({ role: "admin", active: true })
    .eq("id", data.user.id);
  if (pe) throw pe;
  console.log(`Admin created: ${email}`);
  if (generated)
    console.log(`Temporary password (shown once, change it at first sign-in): ${password}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
