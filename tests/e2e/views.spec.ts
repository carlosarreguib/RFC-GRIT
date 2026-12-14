import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser } from "@playwright/test";
import type { Database } from "../../src/types/database";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

/**
 * Phase 7 acceptance: with the migrated data and currentMonth = 2026-12-01 every reference figure of
 * DOMAIN_RULES §10 appears on screen. A read-only user is used on purpose: everybody sees everything.
 */
const STATE = {
  consulta: "test-results/auth-view-consulta.json",
  admin: "test-results/auth-view-admin.json",
};

test.describe("RFC, Dashboard and calendars (real data, current month pinned to 2026-12)", () => {
  test.skip(!URL || !SECRET, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");

  const stamp = Date.now();
  const password = `Pw-${randomUUID()}`;
  const emails = {
    consulta: `e2e-view-consulta-${stamp}@example.com`,
    admin: `e2e-view-admin-${stamp}@example.com`,
  };
  const admin = () =>
    createClient<Database>(URL!, SECRET!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

  /** signs in once per role (Supabase rate-limits sign-ins) and keeps the session for the tests */
  async function saveSession(browser: Browser, email: string, path: string) {
    // (explicit: the describe-level storageState would otherwise be applied to this context too)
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

  test.use({ storageState: STATE.consulta });

  test.beforeAll(async ({ browser }) => {
    for (const [role, email] of Object.entries(emails)) {
      const { data, error } = await admin().auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error) throw error;
      await admin()
        .from("profiles")
        .update({ role: role as "consulta" | "admin" })
        .eq("id", data.user.id);
    }
    // pin the month so the figures do not depend on today's date
    await admin().from("settings").update({ current_month_override: "2026-12-01" }).eq("id", 1);
    await saveSession(browser, emails.consulta, STATE.consulta);
    await saveSession(browser, emails.admin, STATE.admin);
  });

  test.afterAll(async () => {
    const a = admin();
    await a.from("settings").update({ current_month_override: null }).eq("id", 1);
    await a.from("sales").delete().like("notes", `e2e-view-${stamp}%`);
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) {
      if (u.email?.startsWith("e2e-view-") && u.email.includes(String(stamp)))
        await a.auth.admin.deleteUser(u.id);
    }
  });

  test("Dashboard, Year = 2026: KPIs, data checks, quota and top customers match §10", async ({
    page,
  }) => {
    await page.goto("/dashboard?year=2026");
    const kpi = (id: string) => page.getByTestId(id);
    await expect(kpi("kpi-sales-t")).toContainText("607,9");
    await expect(kpi("kpi-sales-keur")).toContainText("20.600,9");
    await expect(kpi("kpi-purchases-t")).toContainText("728,2");
    await expect(kpi("kpi-purchases-keur")).toContainText("15.696,6");
    await expect(kpi("kpi-lines")).toContainText("3.617");
    await expect(kpi("kpi-avg-sales")).toContainText("33,89");
    await expect(kpi("kpi-avg-purchase")).toContainText("21,55");
    await expect(kpi("kpi-gross")).toContainText("55.200,4");
    await expect(kpi("kpi-pipeline")).toContainText("5.543,3");
    await expect(kpi("kpi-conversion")).toContainText("98,4 %");
    await expect(kpi("kpi-reclaimed")).toContainText("59,1");
    await expect(kpi("kpi-breaks")).toContainText("4");
    await expect(kpi("kpi-sales-margin")).toContainText("0");

    for (const id of ["check-purchases", "check-sales", "check-total", "check-recipes"]) {
      await expect(page.getByTestId(id)).toContainText("0");
    }

    // alarms: the four positions with a forecast break
    const alarms = page.getByTestId("alarms");
    for (const p of ["R-134a EU", "R-410A EU", "R-410A CN", "R-513A"])
      await expect(alarms.getByTestId(`break-${p}`)).toBeVisible();
    await expect(alarms.getByTestId("break-R-513A")).toContainText("-0,165");

    // F-Gas quota table: 173 719,5 confirmed, 214 505,5 forecast, December 40 786
    const quota = page.getByTestId("quota-table");
    await expect(quota).toContainText("173.719,5");
    await expect(quota).toContainText("214.505,5");
    await expect(quota).toContainText("40.786,0");

    // top customers (table view of the chart)
    await page
      .getByText("Top 10 clientes")
      .locator("..")
      .locator("..")
      .getByText("Ver como tabla")
      .click();
    const top = page.locator("details", { hasText: "Cliente A" });
    await expect(top).toContainText("Cliente A");
    await expect(top).toContainText("5.672,1");
    await expect(top).toContainText("Cliente B");
    await expect(top).toContainText("3.162,0");

    // counted sales table: total 20 600,9 k€
    await expect(page.getByTestId("sales-table")).toContainText("20.600,9");
  });

  test("Dashboard filters live in the URL and are shareable", async ({ page }) => {
    await page.goto("/dashboard?year=2026");
    const lines = (await page.getByTestId("kpi-lines").innerText()).replace(/\D/g, "");
    expect(lines).toBe("3617");
    await page.getByLabel("Tipo", { exact: true }).selectOption("Sale");
    await expect(page).toHaveURL(/type=Sale/);
    await expect(page.getByTestId("kpi-purchases-t")).toContainText("0,0"); // purchases filtered out
    await expect(page.getByTestId("kpi-sales-t")).toContainText("607,9");
    // opening the same URL (as another person would) gives the same view
    await page.goto(page.url());
    await expect(page.getByLabel("Tipo", { exact: true })).toHaveValue("Sale");
    await page.getByRole("button", { name: "Limpiar filtros" }).click();
    await expect(page).not.toHaveURL(/type=Sale/);
  });

  test("RFC: closing stock, break months, WAC and stock value of §10", async ({ page }) => {
    await page.goto("/rfc");
    await expect(page.getByTestId("current-month")).toContainText("dic 26");
    const summary = page.getByTestId("rfc-stock-summary");
    const row = (name: string) =>
      summary.locator("tbody tr").filter({ has: page.getByRole("cell", { name, exact: true }) });
    await expect(row("R-134a EU")).toContainText("-18,500");
    await expect(row("R-134a EU")).toContainText("ene 27"); // first break month
    await expect(row("R-410A EU")).toContainText("-10,800");
    await expect(row("R-410A CN")).toContainText("-7,200");
    await expect(row("R-513A")).toContainText("-0,165");
    await expect(row("R-513A")).toContainText("ago 27");
    await expect(row("R-1234ze")).toContainText("1,000");
    await expect(row("R-1234ze (A)")).toContainText("0,010");
    await expect(row("R-1234ze Total")).toContainText("1,010");

    const wac = page.getByTestId("rfc-wac-summary");
    const wacRow = (name: string) =>
      wac.locator("tbody tr").filter({ has: page.getByRole("cell", { name, exact: true }) });
    await expect(wacRow("R-1234ze")).toContainText("4,15");
    await expect(wacRow("R-1234ze (A)")).toContainText("2,00");

    // detail block: stock value 4,15 k€ for R-1234ze, break status on R-513A
    const ze = page.getByTestId("rfc-detail-R-1234ze");
    await ze.locator("summary").click();
    await expect(ze.locator("tr").filter({ hasText: "Valor de stock" })).toContainText("4,15");
    const r513 = page.getByTestId("rfc-detail-R-513A");
    await expect(r513.locator("summary")).toContainText("Rotura ago 27");
  });

  test("Purchase Forecast 2026 and the CN quota of 2023-2026", async ({ page }) => {
    await page.goto("/purchase-forecast?year=2026");
    const origin = page.getByTestId("pf-origin");
    await expect(origin.locator("tr").filter({ hasText: /^EU/ })).toContainText("463.885");
    await expect(origin.locator("tr").filter({ hasText: /^CN/ })).toContainText("233.900");
    await expect(origin.locator("tr").filter({ hasText: /^Total/ })).toContainText("728.222");
    await expect(page.getByTestId("pf-quota")).toContainText("214.505,5");
    await expect(page.getByTestId("pf-quota")).toContainText("40.786,0"); // December

    // current month: red border + aria-current on the header
    await expect(page.getByTestId("pf-origin").locator('th[aria-current="date"]')).toContainText(
      "dic",
    );

    for (const [year, total] of [
      ["2023", "349.117,4"],
      ["2024", "221.520,0"],
      ["2025", "177.760,0"],
    ] as const) {
      await page.goto(`/purchase-forecast?year=${year}`);
      await expect(
        page.getByTestId("pf-quota").locator("tr").filter({ hasText: "Acumulado" }),
      ).toContainText(total);
    }

    // views: confirmed only / forecast only are different subsets
    await page.goto("/purchase-forecast?year=2026&view=Forecast%20only");
    await expect(
      page
        .getByTestId("pf-origin")
        .locator("tr")
        .filter({ hasText: /^Total/ }),
    ).not.toContainText("728.222");
  });

  test("Sales Forecast 2026 shows the corrected Integration figures (deviation 9.1)", async ({
    page,
  }) => {
    await page.goto("/sales-forecast?year=2026");
    const ch = page.getByTestId("sf-channel");
    await expect(ch.locator("tr").filter({ hasText: /^Distribution/ })).toContainText("237.155");
    await expect(ch.locator("tr").filter({ hasText: /^Integration/ })).toContainText("370.714,7");
    await expect(ch.locator("tr").filter({ hasText: /^Total/ })).toContainText("607.869,7");
    await expect(ch.locator("tr").filter({ hasText: "recicladas" })).toContainText("59.141,6");
    // January Integration is 31 244 (the Excel showed 29 460 by mistake)
    await expect(ch.locator("tr").filter({ hasText: /^Integration/ })).toContainText("31.244");
  });

  test("a line with mandatory fields empty is counted on the Dashboard and linked to the grid", async ({
    page,
  }) => {
    const a = admin();
    const product = (await a.from("products").select("id").eq("name", "R-1234yf").single()).data!
      .id;
    const { error } = await a.from("sales").insert({
      type: "Sale",
      product_id: product,
      qty: 10,
      date: "2026-11-10",
      status: "Delivered",
      notes: `e2e-view-${stamp}-x`, // no market / customer / price
    });
    expect(error).toBeNull();

    await page.goto("/dashboard");
    await expect(page.getByTestId("check-sales")).toContainText("1");
    await page.getByTestId("check-sales").getByRole("link", { name: "1" }).click();
    await expect(page).toHaveURL(/\/sales\?issues=1/);
    await expect(page.getByText("Solo líneas con datos obligatorios vacíos")).toBeVisible();
    await expect(page.getByText(/^1 de \d+ filas$/)).toBeVisible();
  });

  test("an admin can simulate another current month (and go back to the real one)", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ storageState: STATE.admin });
    const page = await ctx.newPage();
    await page.goto("/rfc");
    await page.getByLabel("Simular mes actual").fill("2027-03");
    await page.getByRole("button", { name: "Simular" }).click();
    await expect(page.getByTestId("current-month")).toContainText("mar 27", { timeout: 20_000 });
    await expect(page.getByTestId("current-month")).toContainText("simulado", { timeout: 20_000 });
    await page.getByRole("button", { name: "Usar el mes real" }).click();
    await expect(page.getByTestId("current-month")).not.toContainText("simulado", {
      timeout: 20_000,
    });
    await ctx.close();
    // the month simulated by an admin is a global setting: restore the pinned month for the next runs
    await admin().from("settings").update({ current_month_override: "2026-12-01" }).eq("id", 1);
  });

  test("read-only users get no month control", async ({ page }) => {
    await page.goto("/rfc");
    await expect(page.getByTestId("current-month")).toBeVisible();
    await expect(page.getByLabel("Simular mes actual")).toHaveCount(0);
  });
});
