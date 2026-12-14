import { expect, test } from "@playwright/test";

test("anonymous users are sent to the login page, keeping the destination", async ({ page }) => {
  await page.goto("/rfc");
  await expect(page).toHaveURL(/\/login\?next=%2Frfc$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("language can be switched on the login page", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByText("Sign in", { exact: true }).first()).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("wrong credentials show an error and the form stays on /login", async ({ page }) => {
  test.skip(!process.env.NEXT_PUBLIC_SUPABASE_URL, "needs Supabase env");
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Contraseña").fill("wrong-password-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Email o contraseña incorrectos" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("forgot password always answers 'sent' (no user enumeration)", async ({ page }) => {
  test.skip(!process.env.NEXT_PUBLIC_SUPABASE_URL, "needs Supabase env");
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("nobody-at-all@example.com");
  await page.getByRole("button", { name: "Enviar enlace" }).click();
  await expect(page.getByRole("status")).toContainText("Si el email existe");
});
