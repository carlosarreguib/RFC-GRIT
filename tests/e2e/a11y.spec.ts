import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import type { Database } from "../../src/types/database";
import { saveSession } from "./session";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const STATE = "test-results/auth-a11y-admin.json";

const SCREENS = [
  "/dashboard",
  "/rfc",
  "/purchases",
  "/sales",
  "/purchase-forecast",
  "/products",
  "/companies",
  "/settings",
  "/users",
  "/year-close",
  "/quotes",
  "/quotes/offers",
  "/quotes/costs",
  "/account",
];

/** Phase 11: automatic WCAG 2.1 A/AA audit (axe) of the login and every screen; no serious violations. */
test.describe("accessibility (axe, WCAG 2.1 A/AA)", () => {
  test.skip(!URL || !SECRET, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");

  const stamp = Date.now();
  const password = `Pw-${randomUUID()}`;
  const email = `e2e-a11y-${stamp}@example.com`;
  const admin = () =>
    createClient<Database>(URL!, SECRET!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

  const audit = async (page: import("@playwright/test").Page) => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    return violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map(
        (v) =>
          `${v.id} (${v.impact}): ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(" "))
            .join(" | ")}`,
      );
  };

  test.beforeAll(async ({ browser }) => {
    const a = admin();
    const { data, error } = await a.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: "admin" },
    });
    if (error) throw error;
    await a.from("profiles").update({ role: "admin" }).eq("id", data.user.id);
    await saveSession(browser, email, password, STATE);
  });

  test.afterAll(async () => {
    const a = admin();
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) if (u.email === email) await a.auth.admin.deleteUser(u.id);
  });

  test("login page", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: undefined });
    const page = await ctx.newPage();
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    expect(await audit(page)).toEqual([]);
    await ctx.close();
  });

  for (const path of SCREENS) {
    test(`screen ${path}`, async ({ browser }) => {
      const ctx = await browser.newContext({ storageState: STATE });
      const page = await ctx.newPage();
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({
        timeout: 60_000,
      });
      await page.waitForLoadState("networkidle");
      expect(await audit(page)).toEqual([]);
      await ctx.close();
    });
  }
});
