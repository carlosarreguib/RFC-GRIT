import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Download, type Page } from "@playwright/test";
import { pdfPages, readWorkbook, rowValues } from "../unit/export-helpers";
import type { Database } from "../../src/types/database";
import { n, ui } from "./expected";
import { pageFor, saveSession } from "./session";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const STATE = {
  consulta: "test-results/auth-export-consulta.json",
  admin: "test-results/auth-export-admin.json",
};

/** Phase 8 acceptance: the files open correctly and their figures are the ones on screen. */
test.describe("Excel and PDF exports (real data, current month pinned to 2026-12)", () => {
  test.skip(!URL || !SECRET, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");

  const stamp = Date.now();
  const password = `Pw-${randomUUID()}`;
  const emails = {
    consulta: `e2e-exp-consulta-${stamp}@example.com`,
    admin: `e2e-exp-admin-${stamp}@example.com`,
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
    await admin().from("settings").update({ current_month_override: "2026-12-01" }).eq("id", 1);
    await saveSession(browser, emails.consulta, password, STATE.consulta);
    await saveSession(browser, emails.admin, password, STATE.admin);
  });

  test.afterAll(async () => {
    const a = admin();
    await a.from("settings").update({ current_month_override: null }).eq("id", 1);
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) {
      if (u.email?.startsWith("e2e-exp-") && u.email.includes(String(stamp)))
        await a.auth.admin.deleteUser(u.id);
    }
  });

  async function download(
    page: Page,
    click: () => Promise<void>,
  ): Promise<{ file: Download; buf: Buffer }> {
    const [file] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), click()]);
    return { file, buf: readFileSync((await file.path())!) };
  }

  test("Dashboard: Excel and PDF carry the filtered figures of the screen", async ({ page }) => {
    await page.goto("/dashboard?year=2026");
    const lines = Number((await page.getByTestId("kpi-lines").innerText()).replace(/\D/g, ""));
    expect(lines).toBe(ui.dashboard.kpis.lines);

    const x = await download(page, () => page.getByTestId("export-xlsx").click());
    expect(x.file.suggestedFilename()).toMatch(/^rfc-dashboard-\d{8}-\d{4}\.xlsx$/);
    const wb = await readWorkbook(x.buf);
    expect(wb.getWorksheet("Movimientos")!.rowCount).toBe(lines + 1);
    const kpi = wb
      .getWorksheet("Resumen")!
      .getRows(1, 40)!
      .find((r) => r.getCell(1).value === "Ventas contadas (t)")!;
    expect(kpi.getCell(2).value).toBeCloseTo(ui.dashboard.kpis.countedSalesT!, 6);

    const p = await download(page, () => page.getByTestId("export-pdf").click());
    expect(p.file.suggestedFilename()).toMatch(/^rfc-dashboard-\d{8}-\d{4}\.pdf$/);
    expect(p.buf.subarray(0, 5).toString()).toBe("%PDF-");
    const text = (await pdfPages(p.buf)).join("\n");
    for (const s of [
      "Refrigerants RFC",
      "Usuario:",
      "Año = 2026",
      n(ui.dashboard.kpis.countedSalesT),
      n(ui.dashboard.kpis.countedSalesKEur, 0),
      n(ui.dashboard.kpis.lines, 0),
      ui.dashboard.topCustomers[0]!.customer,
    ])
      expect(text).toContain(s);
  });

  test("a filter chosen on the screen is applied to the file", async ({ page }) => {
    await page.goto("/dashboard?year=2026&type=Sale");
    const sales = Number((await page.getByTestId("kpi-lines").innerText()).replace(/\D/g, ""));
    const x = await download(page, () => page.getByTestId("export-xlsx").click());
    const wb = await readWorkbook(x.buf);
    expect(wb.getWorksheet("Movimientos")!.rowCount).toBe(sales + 1);
    expect(JSON.stringify(wb.getWorksheet("Resumen")!.getRow(4).values)).toContain("Tipo: Sale");
  });

  test("RFC: Excel and PDF", async ({ page }) => {
    await page.goto("/rfc");
    const x = await download(page, () => page.getByTestId("export-xlsx").click());
    const wb = await readWorkbook(x.buf);
    const stock = wb.getWorksheet("Stock (t)")!;
    const row = stock.getRows(2, 40)!.find((r) => r.getCell(1).value === "R-134a EU")!;
    expect(row.getCell(2).value).toBeCloseTo(ui.rfc.r134aEuClosingJan!, 9);

    const p = await download(page, () => page.getByTestId("export-pdf").click());
    const text = (await pdfPages(p.buf)).join("\n");
    // the first position with a forecast break, if the real data has one
    const alert = ui.alerts[0];
    for (const s of [
      "Resumen de stock",
      "R-134a EU",
      ...(alert ? [alert.position, n(alert.minStock, 3)] : []),
      "Resumen de WAC",
      n(ui.rfc.ze.wac, 2),
    ])
      expect(text).toContain(s);
  });

  test("Purchase and Sales Forecast: Excel and PDF", async ({ page }) => {
    await page.goto("/purchase-forecast?year=2026");
    const x = await download(page, () => page.getByTestId("export-xlsx").click());
    const wb = await readWorkbook(x.buf);
    expect(rowValues(wb.getWorksheet("Por origen")!, 4)[13]).toBeCloseTo(
      ui.purchaseForecast.total,
      6,
    );
    const p = await download(page, () => page.getByTestId("export-pdf").click());
    expect((await pdfPages(p.buf)).join("\n")).toContain(n(ui.purchaseForecast.total, 0));

    await page.goto("/sales-forecast?year=2026");
    const x2 = await download(page, () => page.getByTestId("export-xlsx").click());
    const ch = (await readWorkbook(x2.buf)).getWorksheet("Por canal")!;
    expect(rowValues(ch, 3)[13]).toBeCloseTo(ui.salesForecast.Integration!, 6);
    const p2 = await download(page, () => page.getByTestId("export-pdf").click());
    expect((await pdfPages(p2.buf)).join("\n")).toContain(n(ui.salesForecast.Integration!, 0));
  });

  test("grids: the Excel holds exactly the rows being shown (search applied)", async ({ page }) => {
    await page.goto("/sales");
    await expect(page.locator(".dsg-container")).toBeVisible();
    await page.getByLabel("Buscar…").fill("R-134a");
    const count = page.getByRole("status").filter({ hasText: /\d+ de \d+ filas/ });
    await expect(count).toContainText(/^\d+ de \d+ filas/);
    const shown = Number(/^(\d+) de/.exec((await count.innerText()).trim())![1]);
    expect(shown).toBeGreaterThan(0);

    const x = await download(page, () => page.getByTestId("grid-export").click());
    expect(x.file.suggestedFilename()).toMatch(/^rfc-sales-\d{8}-\d{4}\.xlsx$/);
    const ws = (await readWorkbook(x.buf)).getWorksheet("Ventas")!;
    expect(ws.rowCount).toBe(shown + 1);
    const headers = rowValues(ws, 1) as string[];
    ws.eachRow((r, n) => n > 1 && expect(JSON.stringify(r.values)).toContain("R-134a"));
    expect(headers).toContain("kg contados"); // calculated columns are exported too

    await page.goto("/purchases");
    await expect(page.locator(".dsg-container")).toBeVisible();
    const px = await download(page, () => page.getByTestId("grid-export").click());
    expect((await readWorkbook(px.buf)).getWorksheet("Compras")!.rowCount).toBeGreaterThan(100);
  });

  test("the full export is for admins: every table in its own sheet", async ({
    browser,
    request,
  }) => {
    const { page, close } = await pageFor(browser, STATE.admin);
    await page.goto("/settings");
    const x = await download(page, () => page.getByTestId("export-all").click());
    const wb = await readWorkbook(x.buf);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Settings",
      "Quotas",
      "Statuses",
      "Markets",
      "Reps",
      "Incoterms",
      "Companies",
      "Products",
      "Recipes",
      "Purchases",
      "Sales",
    ]);
    // row counts follow the live tables (other people may be entering data while the suite runs)
    const count = async (t: "purchases" | "sales" | "companies") =>
      (await admin().from(t).select("id", { count: "exact", head: true })).count!;
    expect(wb.getWorksheet("Purchases")!.rowCount).toBe((await count("purchases")) + 1);
    expect(wb.getWorksheet("Sales")!.rowCount).toBe((await count("sales")) + 1);
    expect(wb.getWorksheet("Companies")!.rowCount).toBe((await count("companies")) + 1);
    await close();

    // a read-only user neither sees the link nor can call the endpoint
    await page
      .context()
      .close()
      .catch(() => {});
    const denied = await request.get("/api/export/all?format=xlsx");
    expect(denied.status()).toBe(403);
  });

  test("anonymous requests are refused", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: undefined });
    for (const url of ["/api/export/rfc?format=pdf", "/api/export/dashboard?format=xlsx"]) {
      const res = await ctx.request.get(url, { maxRedirects: 0 });
      expect([307, 401]).toContain(res.status()); // the proxy redirects to /login, the handler would answer 401
    }
    const post = await ctx.request.post("/api/export/sales", {
      data: { ids: [] },
      maxRedirects: 0,
    });
    expect([307, 401]).toContain(post.status());
    await ctx.close();
  });
});
