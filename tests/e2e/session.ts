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
  try {
    // the quote-only role is sent on to the quotation tool
    await expect(page).toHaveURL(/\/(dashboard|quotes)$/, { timeout: 45_000 });
  } catch (e) {
    // surface why the sign-in failed (wrong password, rate limit, …) instead of a bare URL mismatch
    const alerts = await page.getByRole("alert").allInnerTexts();
    throw new Error(
      `Sign-in as ${email} failed at ${page.url()}: ${alerts.join(" | ")} (${String(e).slice(0, 80)})`,
    );
  }
  await ctx.storageState({ path });
  await ctx.close();
}

/** A fresh page that is already signed in as the role stored in `path`. */
export async function pageFor(browser: Browser, path: string) {
  const ctx = await browser.newContext({ storageState: path });
  return { page: await ctx.newPage(), close: () => ctx.close() };
}
