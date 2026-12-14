import { expect, type Browser } from "@playwright/test";

/**
 * Signs in once and stores the session. Supabase rate-limits sign-ins per IP, so the suites reuse
 * one session per role instead of logging in again in every test.
 */
export async function saveSession(browser: Browser, email: string, password: string, path: string) {
  // explicit `storageState: undefined`: a describe-level storageState must not leak into this context
  const ctx = await browser.newContext({ storageState: undefined });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await ctx.storageState({ path });
  await ctx.close();
}

/** A fresh page that is already signed in as the role stored in `path`. */
export async function pageFor(browser: Browser, path: string) {
  const ctx = await browser.newContext({ storageState: path });
  return { page: await ctx.newPage(), close: () => ctx.close() };
}
