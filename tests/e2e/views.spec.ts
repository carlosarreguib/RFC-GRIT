import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import type { Database } from "../../src/types/database";
import { monthLabel, n, nMax, pct, ui } from "./expected";
import { saveSession } from "./session";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

/**
 * Phase 7 acceptance: with the real data and currentMonth = 2026-12-01 every reference figure of
 * DOMAIN_RULES §10 (read from the database snapshot, see ./expected.ts) appears on screen. A read-only user is used on purpose: everybody sees everything.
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
    await saveSession(browser, emails.consulta, password, STATE.consulta);
    await saveSession(browser, emails.admin, password, STATE.admin);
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
    const k = ui.dashboard.kpis as Record<string, number>;
    await expect(kpi("kpi-sales-t")).toContainText(n(k.countedSalesT));
    await expect(kpi("kpi-sales-keur")).toContainText(n(k.countedSalesKEur, 0));
    await expect(kpi("kpi-purchases-t")).toContainText(n(k.countedPurchasesT));
    await expect(kpi("kpi-purchases-keur")).toContainText(n(k.countedPurchasesKEur, 0));
    await expect(kpi("kpi-lines")).toContainText(n(k.lines, 0));
    await expect(kpi("kpi-avg-sales")).toContainText(n(k.avgSalesPrice, 2));
    await expect(kpi("kpi-avg-purchase")).toContainText(n(k.avgPurchasePrice, 2));
    await expect(kpi("kpi-gross")).toContainText(n(k.grossOfferedKEur, 0));
    await expect(kpi("kpi-pipeline")).toContainText(n(k.weightedPipelineKEur, 0));
    await expect(kpi("kpi-conversion")).toContainText(pct(k.conversion));
    await expect(kpi("kpi-reclaimed")).toContainText(n(k.reclaimedSalesT));
    await expect(kpi("kpi-breaks")).toContainText(String(k.positionsWithBreak));
    await expect(kpi("kpi-sales-margin")).toContainText("0");

    for (const id of ["check-purchases", "check-sales", "check-total", "check-recipes"]) {
      await expect(page.getByTestId(id)).toContainText("0");
    }

    // alarms: the positions with a forecast break
    const alarms = page.getByTestId("alarms");
    for (const al of ui.alerts) {
      await expect(alarms.getByTestId(`break-${al.position}`)).toBeVisible();
      await expect(alarms.getByTestId(`break-${al.position}`)).toContainText(n(al.minStock, 3));
    }

    // F-Gas quota table: confirmed, forecast (planned) and December
    const quota = page.getByTestId("quota-table");
    await expect(quota).toContainText(n(ui.dashboard.quotaActual, 0));
    await expect(quota).toContainText(n(ui.dashboard.quotaPlanned, 0));
    await expect(quota).toContainText(n(ui.dashboard.quotaDecember, 0));

    // top customers (table view of the chart)
    await page
      .getByText("Top 10 clientes")
      .locator("..")
      .locator("..")
      .getByText("Ver como tabla")
      .click();
    const [c1, c2] = ui.dashboard.topCustomers;
    const top = page.locator("details", { hasText: c1!.customer });
    await expect(top).toContainText(c1!.customer);
    await expect(top).toContainText(n(c1!.kEur, 0));
    await expect(top).toContainText(c2!.customer);
    await expect(top).toContainText(n(c2!.kEur, 0));

    // counted sales table: total k€
    await expect(page.getByTestId("sales-table")).toContainText(n(ui.dashboard.salesTableKEur, 0));
  });

  test("Dashboard filters live in the URL and are shareable", async ({ page }) => {
    await page.goto("/dashboard?year=2026");
    const lines = (await page.getByTestId("kpi-lines").innerText()).replace(/\D/g, "");
    expect(lines).toBe(String(ui.dashboard.kpis.lines));
    await page.getByLabel("Tipo", { exact: true }).selectOption("Sale");
    await expect(page).toHaveURL(/type=Sale/);
    await expect(page.getByTestId("kpi-purchases-t")).toContainText("0,0"); // purchases filtered out
    await expect(page.getByTestId("kpi-sales-t")).toContainText(n(ui.dashboard.kpis.countedSalesT));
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
    for (const al of ui.alerts) {
      await expect(row(al.position)).toContainText(n(al.minStock, 3));
      await expect(row(al.position)).toContainText(monthLabel(al.firstBreakMonth)); // first break month
    }
    await expect(row("R-1234ze")).toContainText(n(ui.rfc.ze.closing, 3));
    await expect(row("R-1234ze (A)")).toContainText(n(ui.rfc.zeA.closing, 3));
    await expect(row("R-1234ze Total")).toContainText(n(ui.rfc.zeTotalClosingJan, 3));

    const wac = page.getByTestId("rfc-wac-summary");
    const wacRow = (name: string) =>
      wac.locator("tbody tr").filter({ has: page.getByRole("cell", { name, exact: true }) });
    await expect(wacRow("R-1234ze")).toContainText(n(ui.rfc.ze.wac, 2));
    await expect(wacRow("R-1234ze (A)")).toContainText(n(ui.rfc.zeA.wac, 2));

    // detail block: stock value of R-1234ze, break status of the positions with a forecast break
    const ze = page.getByTestId("rfc-detail-R-1234ze");
    await ze.locator("summary").click();
    await expect(ze.locator("tr").filter({ hasText: "Valor de stock" })).toContainText(
      n(ui.rfc.ze.stockValue, 0),
    );
    for (const al of ui.alerts)
      await expect(page.getByTestId(`rfc-detail-${al.position}`).locator("summary")).toContainText(
        `Rotura ${monthLabel(al.firstBreakMonth)}`,
      );
  });

  test("Purchase Forecast 2026 and the CN quota of 2023-2026", async ({ page }) => {
    await page.goto("/purchase-forecast?year=2026");
    const origin = page.getByTestId("pf-origin");
    const pf = ui.purchaseForecast;
    await expect(origin.locator("tr").filter({ hasText: /^EU/ })).toContainText(nMax(pf.EU));
    await expect(origin.locator("tr").filter({ hasText: /^CN/ })).toContainText(nMax(pf.CN));
    await expect(origin.locator("tr").filter({ hasText: /^Total/ })).toContainText(nMax(pf.total));
    await expect(page.getByTestId("pf-quota")).toContainText(n(pf.quotaByYear["2026"], 0));
    await expect(page.getByTestId("pf-quota")).toContainText(n(pf.quotaDecember2026, 0)); // December

    // current month: red border + aria-current on the header
    await expect(page.getByTestId("pf-origin").locator('th[aria-current="date"]')).toContainText(
      "dic",
    );

    for (const year of ["2023", "2024", "2025"] as const) {
      const total = n(pf.quotaByYear[year], 0);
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
    ).not.toContainText(nMax(pf.total));
  });

  test("Sales Forecast 2026 shows the corrected Integration figures (deviation 9.1)", async ({
    page,
  }) => {
    await page.goto("/sales-forecast?year=2026");
    const ch = page.getByTestId("sf-channel");
    const sf = ui.salesForecast;
    await expect(ch.locator("tr").filter({ hasText: /^Distribution/ })).toContainText(
      nMax(sf.Distribution!),
    );
    await expect(ch.locator("tr").filter({ hasText: /^Integration/ })).toContainText(
      nMax(sf.Integration!),
    );
    await expect(ch.locator("tr").filter({ hasText: /^Total/ })).toContainText(nMax(sf.Total!));
    await expect(ch.locator("tr").filter({ hasText: "recicladas" })).toContainText(
      nMax(sf.Reclaimed!),
    );
    // January Integration (the Excel showed a wrong figure here, deviation 9.1)
    await expect(ch.locator("tr").filter({ hasText: /^Integration/ })).toContainText(
      nMax(sf.IntegrationJan!),
    );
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
