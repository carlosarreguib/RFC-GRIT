import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import type { Database } from "../../src/types/database";
import { saveSession } from "./session";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const STATE = "test-results/auth-alerts-consulta.json";

/** Phase 9 acceptance: stock-break alerts are shown inside the app (no e-mail). */
test.describe("in-app stock alerts (real data, current month pinned to 2026-12)", () => {
  test.skip(!URL || !SECRET, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");

  const stamp = Date.now();
  const tag = `e2e-alerts-${stamp}`;
  const password = `Pw-${randomUUID()}`;
  const email = `e2e-alerts-${stamp}@example.com`;
  const admin = () =>
    createClient<Database>(URL!, SECRET!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

  test.use({ storageState: STATE });

  test.beforeAll(async ({ browser }) => {
    const { data, error } = await admin().auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    await admin().from("profiles").update({ role: "consulta" }).eq("id", data.user.id);
    await admin().from("settings").update({ current_month_override: "2026-12-01" }).eq("id", 1);
    await saveSession(browser, email, password, STATE);
  });

  test.afterAll(async () => {
    const a = admin();
    await a.from("settings").update({ current_month_override: null }).eq("id", 1);
    await a.from("sales").delete().like("notes", `${tag}%`);
    await new Promise((r) => setTimeout(r, 1500));
    await a.from("sales").delete().like("notes", `${tag}%`);
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) if (u.email === email) await a.auth.admin.deleteUser(u.id);
  });

  test("with the real data the four breaks show up as pending inventory, in a softer notice", async ({
    page,
  }) => {
    await page.goto("/purchases");
    const pending = page.getByTestId("stock-alerts-pending");
    await expect(pending).toBeVisible({ timeout: 60_000 });
    await expect(pending).toContainText(
      "4 posiciones con rotura prevista están pendientes de inventario",
    );
    for (const p of ["R-134a EU", "R-410A EU", "R-410A CN", "R-513A"])
      await expect(pending).toContainText(p);
    await expect(pending.getByRole("link", { name: "Cargar inventario" })).toHaveAttribute(
      "href",
      "/purchases",
    );
    // none of them is a "real" alert (their opening stock is not loaded)
    await expect(page.getByTestId("stock-alerts-real")).toHaveCount(0);
  });

  test("the banner is on every screen of the app but not on the login page", async ({
    page,
    browser,
  }) => {
    for (const path of ["/dashboard", "/rfc", "/sales", "/companies"]) {
      await page.goto(path);
      await expect(page.getByTestId("stock-alerts-pending")).toBeVisible({ timeout: 60_000 });
    }
    const anon = await browser.newContext({ storageState: undefined });
    const login = await anon.newPage();
    await login.goto("/login");
    await expect(login.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    await expect(login.getByTestId("stock-alerts")).toHaveCount(0);
    await anon.close();
  });

  test("a real break (stock loaded, sales above it) is a red alert, can be collapsed and remembers it", async ({
    page,
  }) => {
    const a = admin();
    const ze = (await a.from("products").select("id").eq("name", "R-1234ze").single()).data!.id;
    // R-1234ze has 1.0 t of opening stock: sell 5 t in June 2027 -> -4.0 t
    const { error } = await a.from("sales").insert({
      type: "Sale",
      product_id: ze,
      qty: 5000,
      date: "2027-06-15",
      status: "Delivered",
      market: "ES/PT",
      price: 10,
      notes: tag,
    });
    expect(error).toBeNull();

    await page.goto("/rfc");
    const real = page.getByTestId("stock-alerts-real");
    await expect(real).toBeVisible({ timeout: 60_000 });
    await expect(real).toContainText("1 posición con rotura de stock prevista");
    const item = page.getByTestId("alert-R-1234ze");
    await expect(item).toContainText("jun 27");
    await expect(item).toContainText("-4,000 t");
    await expect(real.getByRole("link", { name: "Ver el RFC" })).toHaveAttribute("href", "/rfc");
    // the four pending ones are still reported, apart
    await expect(page.getByTestId("stock-alerts-pending")).toBeVisible();

    // collapse: the details hide, the choice survives a reload (stored in this browser only)
    const toggle = real.getByRole("button", { name: "Ocultar detalle" });
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.click();
    await expect(item).toBeHidden();
    await page.reload();
    await expect(real.getByRole("button", { name: "Mostrar detalle" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(page.getByTestId("alert-R-1234ze")).toBeHidden();
    await real.getByRole("button", { name: "Mostrar detalle" }).click();
    await expect(page.getByTestId("alert-R-1234ze")).toBeVisible();

    // the Dashboard KPI counts it too (5 positions with a break now)
    await page.goto("/dashboard");
    await expect(page.getByTestId("kpi-breaks")).toContainText("5");
    await expect(page.getByTestId("break-R-1234ze")).toBeVisible();
    await expect(page.getByTestId("break-R-134a EU")).toContainText("pendiente de inventario");
    await expect(page.getByTestId("break-R-1234ze")).not.toContainText("pendiente de inventario");
  });

  test("once the break disappears the red alert goes away", async ({ page }) => {
    await admin().from("sales").delete().like("notes", `${tag}%`);
    await page.goto("/rfc");
    await expect(page.getByTestId("stock-alerts-pending")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("stock-alerts-real")).toHaveCount(0);
  });

  test("the alerts endpoint requires a session", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: undefined });
    const res = await ctx.request.get("/api/alerts", { maxRedirects: 0 });
    expect([307, 401]).toContain(res.status());
    await ctx.close();
  });
});
