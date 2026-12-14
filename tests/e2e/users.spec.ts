import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;

test.describe("users, roles and sign-in (real Supabase project, test users are deleted afterwards)", () => {
  test.skip(
    !URL || !PUBLISHABLE || !SECRET,
    "needs NEXT_PUBLIC_SUPABASE_URL, publishable and secret keys",
  );

  const stamp = Date.now();
  const adminEmail = `e2e-admin-${stamp}@example.com`;
  const adminPassword = `Adm-${randomUUID()}`;
  const salesEmail = `e2e-comercial-${stamp}@example.com`;
  const tempPassword = `Temp-${randomUUID()}`;
  const finalPassword = `Final-${randomUUID()}`;
  const createdIds: string[] = [];

  const admin = () =>
    createClient(URL!, SECRET!, { auth: { persistSession: false, autoRefreshToken: false } });

  test.beforeAll(async () => {
    const { data, error } = await admin().auth.admin.createUser({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true,
      app_metadata: { role: "admin" },
    });
    if (error) throw error;
    // profiles are created as 'consulta' by the DB trigger; the role is set explicitly
    const { error: roleError } = await admin()
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", data.user.id);
    if (roleError) throw roleError;
    createdIds.push(data.user.id);
  });

  test.afterAll(async () => {
    const a = admin();
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) {
      if (
        u.email?.startsWith("e2e-") &&
        u.email.endsWith("@example.com") &&
        u.email.includes(String(stamp))
      ) {
        await a.auth.admin.deleteUser(u.id);
      }
    }
  });

  async function signIn(page: Page, email: string, password: string) {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Contraseña").fill(password);
    await page.getByRole("button", { name: "Entrar" }).click();
  }

  test("admin creates a 'comercial' user, who signs in, sees everything and cannot edit purchases", async ({
    page,
    browser,
  }) => {
    // --- admin creates the user
    await signIn(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 45_000 });
    await page.getByRole("link", { name: "Usuarios" }).click();
    await expect(page.getByRole("heading", { name: "Usuarios", exact: true })).toBeVisible();

    await page.locator("#new-email").fill(salesEmail);
    await page.locator("#new-name").fill("E2E Comercial");
    await page.locator("#new-password").fill(tempPassword);
    await page.locator("#new-role").selectOption("comercial");
    await page.getByRole("button", { name: "Crear", exact: true }).click();
    await expect(page.getByText("Usuario creado.")).toBeVisible();
    await expect(page.getByTestId(`user-row-${salesEmail}`)).toBeVisible();

    // --- the new user signs in with the temporary password and must change it first
    const ctx = await browser.newContext();
    const sales = await ctx.newPage();
    await signIn(sales, salesEmail, tempPassword);
    await expect(sales).toHaveURL(/\/account\?force=1$/, { timeout: 45_000 });
    await expect(
      sales.getByRole("alert").filter({ hasText: "Debes cambiar la contraseña temporal" }),
    ).toBeVisible();
    await sales.locator("#password").fill(finalPassword);
    await sales.locator("#confirm").fill(finalPassword);
    await sales.getByRole("button", { name: "Guardar contraseña" }).click();
    await expect(sales).toHaveURL(/\/dashboard$/, { timeout: 45_000 });

    // --- sees every data section, but not the admin-only "Usuarios"
    const nav = sales.getByRole("navigation");
    for (const name of [
      "Dashboard",
      "RFC",
      "Compras",
      "Ventas",
      "Purchase Forecast",
      "Sales Forecast",
      "Productos",
      "Empresas",
      "Configuración",
    ]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: "Usuarios" })).toHaveCount(0);
    await sales.goto("/users");
    await expect(sales.getByRole("heading", { name: "Sin acceso" })).toBeVisible();

    // --- the database refuses writes to purchases for this user (RLS), reads are fine
    const client = createClient(URL!, PUBLISHABLE!, { auth: { persistSession: false } });
    const { error: signInError } = await client.auth.signInWithPassword({
      email: salesEmail,
      password: finalPassword,
    });
    expect(signInError).toBeNull();
    const insert = await client
      .from("purchases")
      .insert({ type: "Purchase", product_id: randomUUID(), qty: 1 });
    expect(insert.error?.code).toBe("42501"); // row-level security violation
    const read = await client.from("purchases").select("id", { count: "exact", head: true });
    expect(read.error).toBeNull();
    expect(read.count).toBeGreaterThan(0); // the imported Excel data is visible to every role
    const selfPromote = await client
      .from("profiles")
      .update({ role: "admin" })
      .eq("role", "comercial");
    expect(
      selfPromote.error?.code === "42501" || selfPromote.error?.message?.includes("Only an admin"),
    ).toBe(true);

    // --- language preference is stored in the profile
    await sales.getByRole("button", { name: "English" }).click();
    await expect(sales.locator("html")).toHaveAttribute("lang", "en");
    const { data: users } = await admin().auth.admin.listUsers({ page: 1, perPage: 1000 });
    const id = users!.users.find((u) => u.email === salesEmail)!.id;
    await expect
      .poll(
        async () =>
          (await admin().from("profiles").select("locale").eq("id", id).single()).data?.locale,
      )
      .toBe("en");
    await ctx.close();

    // --- admin deactivates the user: they can no longer sign in
    await page.reload();
    const row = page.getByTestId(`user-row-${salesEmail}`);
    await row.getByRole("button", { name: "Desactivar" }).click();
    await expect(row.getByText("Desactivado")).toBeVisible();

    const ctx2 = await browser.newContext();
    const blocked = await ctx2.newPage();
    await signIn(blocked, salesEmail, finalPassword);
    await expect(blocked.getByRole("alert").filter({ hasText: "desactivado" })).toBeVisible();
    await ctx2.close();
  });

  test("an admin cannot deactivate themselves", async ({ page }) => {
    await signIn(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 45_000 });
    await page.goto("/users");
    const row = page.getByTestId(`user-row-${adminEmail}`);
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: "Desactivar" })).toHaveCount(0);
  });
});
