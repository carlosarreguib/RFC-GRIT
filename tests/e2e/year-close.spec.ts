import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import type { Database } from "../../src/types/database";
import { saveSession } from "./session";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const ADMIN_STATE = "test-results/auth-yearclose-admin.json";
const VIEWER_STATE = "test-results/auth-yearclose-consulta.json";

/**
 * Phase 10 acceptance: closing 2027 makes the RFC 2028 start with the confirmed stocks and the
 * history does not change; the close can be undone while the new year has no movements.
 * It runs on the real project and restores everything it touches (also if it fails midway).
 */
test.describe.serial("guided year close (real data; restored afterwards)", () => {
  test.skip(!URL || !SECRET, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");

  const stamp = Date.now();
  const password = `Pw-${randomUUID()}`;
  const adminEmail = `e2e-close-admin-${stamp}@example.com`;
  const viewerEmail = `e2e-close-viewer-${stamp}@example.com`;
  const db = () =>
    createClient<Database>(URL!, SECRET!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  let quotaBefore: { exists: boolean; value: number | null } = { exists: false, value: null };

  test.use({ storageState: ADMIN_STATE });

  test.beforeAll(async ({ browser }) => {
    const a = db();
    for (const [email, role] of [
      [adminEmail, "admin"],
      [viewerEmail, "consulta"],
    ] as const) {
      const { data, error } = await a.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { role },
      });
      if (error) throw error;
      await a.from("profiles").update({ role }).eq("id", data.user.id);
    }
    const q = await a.from("quotas").select("quota_tco2eq").eq("year", 2028).maybeSingle();
    quotaBefore = { exists: !!q.data, value: q.data?.quota_tco2eq ?? null };
    await a.from("settings").update({ current_month_override: "2026-12-01" }).eq("id", 1);
    await saveSession(browser, adminEmail, password, ADMIN_STATE);
    await saveSession(browser, viewerEmail, password, VIEWER_STATE);
  });

  test.afterAll(async () => {
    const a = db();
    // restore whatever a failed run may have left behind
    await a.from("purchases").delete().eq("source", "Year close");
    await a
      .from("settings")
      .update({ opening_date: "2027-01-01", current_month_override: null })
      .eq("id", 1);
    await a.from("year_closes").delete().gte("created_at", new Date(stamp).toISOString());
    if (quotaBefore.exists)
      await a.from("quotas").update({ quota_tco2eq: quotaBefore.value }).eq("year", 2028);
    else await a.from("quotas").delete().eq("year", 2028);
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? [])
      if (u.email === adminEmail || u.email === viewerEmail) await a.auth.admin.deleteUser(u.id);
  });

  test("only admins see the screen and the menu entry", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: VIEWER_STATE });
    const page = await ctx.newPage();
    await page.goto("/year-close");
    await expect(page.getByRole("heading", { name: "Sin acceso" })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByRole("link", { name: "Cierre de año" })).toHaveCount(0);
    await ctx.close();
  });

  test("close 2027: proposal, real inventory, confirmation; RFC 2028 starts with those stocks", async ({
    page,
  }) => {
    const a = db();
    // one Opening line per stock position: split EU/CN products have two (EU and CN)
    const stock = await a.from("products").select("split_eu_cn").eq("is_stock", true);
    const positions = stock.data!.reduce((n, p) => n + (p.split_eu_cn ? 2 : 1), 0);
    const before = await a.from("purchases").select("id", { count: "exact", head: true });
    const salesBefore = await a.from("sales").select("id", { count: "exact", head: true });

    await page.goto("/year-close");
    await expect(page.getByTestId("step-review")).toBeVisible({ timeout: 60_000 });
    // 1 · review: with the real data the quota of 2028 is not set and openings are pending
    await expect(page.getByTestId("review-quota")).toHaveAttribute("data-ok", "false");
    await expect(page.getByTestId("review-pending")).toHaveAttribute("data-ok", "false");
    await page.getByTestId("next").click();
    // 2 · proposal: one row per stock position (R-1234ze has 1 t of opening stock)
    await expect(page.getByTestId("step-2")).toBeVisible();
    await expect(page.getByTestId("row-R-134a EU")).toBeVisible();
    await expect(page.getByTestId("row-R-1234ze")).toContainText("1.000,0");
    await page.getByTestId("next").click();
    // 3 · real inventory: R-134a EU has 12.345 kg at 6,5 €/kg (the rest keeps the proposal); stock without cost is refused
    await expect(page.getByTestId("step-3")).toBeVisible();
    const num = (t: string) => Number(t.replace(/[^\d,-]/g, "").replace(",", ".")); // "13.355,0" -> 13355
    const totalBefore = num(await page.getByTestId("total-kg").innerText());
    const kgBefore = Number(
      (await page.getByTestId("kg-R-134a EU").inputValue()).replace(/\./g, "").replace(",", "."),
    );
    await page.getByTestId("kg-R-134a EU").fill("12345");
    await page.getByTestId("cost-R-134a EU").fill(""); // the proposal may carry a WAC: clear it
    await expect(page.getByTestId("next")).toBeDisabled();
    await page.getByTestId("cost-R-134a EU").fill("6,5");
    await expect(page.getByTestId("next")).toBeEnabled();
    // only R-134a EU changed: the total moves by the difference with the proposed stock
    await expect
      .poll(async () => num(await page.getByTestId("total-kg").innerText()))
      .toBeCloseTo(totalBefore - kgBefore + 12345, 0);
    await page.getByTestId("next").click();
    // 4 · confirmation
    await expect(page.getByTestId("step-confirm")).toBeVisible();
    await expect(page.getByTestId("summary-changed")).toHaveText("1");
    await page.getByTestId("quota-input").fill("88000");
    await page.getByTestId("close-year").click();
    await page.getByRole("button", { name: "Cerrar año", exact: true }).click();
    await expect(page.getByTestId("close-done")).toBeVisible({ timeout: 60_000 });

    // database: opening date moved, one Opening line per position, quota stored, history intact
    const s = await a.from("settings").select("opening_date").eq("id", 1).single();
    expect(s.data!.opening_date).toBe("2028-01-01");
    const openings = await a
      .from("purchases")
      .select("qty, price, products(name), origin")
      .eq("source", "Year close");
    expect(openings.data!.length).toBe(positions);
    const r134 = openings.data!.find((o) => o.products!.name === "R-134a" && o.origin === "EU")!;
    expect([r134.qty, r134.price]).toEqual([12345, 6.5]);
    expect(
      (await a.from("quotas").select("quota_tco2eq").eq("year", 2028).single()).data!.quota_tco2eq,
    ).toBe(88000);
    const after = await a.from("purchases").select("id", { count: "exact", head: true });
    expect(after.count).toBe((before.count ?? 0) + positions);
    const salesAfter = await a.from("sales").select("id", { count: "exact", head: true });
    expect(salesAfter.count).toBe(salesBefore.count);

    // the RFC now is the 2028 one, starting with the confirmed stock
    await page.goto("/rfc");
    const detail = page.getByTestId("rfc-detail-R-134a EU");
    await expect(detail).toBeVisible({ timeout: 60_000 });
    if (!(await detail.evaluate((el) => (el as HTMLDetailsElement).open)))
      await detail.locator("summary").click();
    await expect(detail.locator("thead")).toContainText("ene 28");
    await expect(detail.locator("tr").filter({ hasText: "Stock inicial" })).toContainText("12,345");
    await expect(detail.locator("summary")).not.toContainText("Pendiente");
  });

  test("undo: the 2027 opening date, quota and data come back", async ({ page }) => {
    const a = db();
    await page.goto("/year-close");
    await page.getByTestId("undo-close").click({ timeout: 60_000 });
    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect(page.getByTestId("undo-close")).toHaveCount(0, { timeout: 60_000 });

    const s = await a.from("settings").select("opening_date").eq("id", 1).single();
    expect(s.data!.opening_date).toBe("2027-01-01");
    const left = await a
      .from("purchases")
      .select("id", { count: "exact", head: true })
      .eq("source", "Year close");
    expect(left.count).toBe(0);
    const q = await a.from("quotas").select("quota_tco2eq").eq("year", 2028).maybeSingle();
    expect(q.data?.quota_tco2eq ?? null).toBe(quotaBefore.value);
    await expect(page.getByTestId("close-history")).toContainText("deshecho");
  });

  test("undo is refused once a movement is entered in the new year", async ({ page }) => {
    const a = db();
    await page.goto("/year-close");
    await expect(page.getByTestId("step-review")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("next").click();
    await page.getByTestId("next").click();
    await page.getByTestId("next").click();
    await page.getByTestId("close-year").click();
    await page.getByRole("button", { name: "Cerrar año", exact: true }).click();
    await expect(page.getByTestId("close-done")).toBeVisible({ timeout: 60_000 });

    const ze = (await a.from("products").select("id").eq("name", "R-1234ze").single()).data!.id;
    const ins = await a.from("sales").insert({
      type: "Sale",
      product_id: ze,
      qty: 10,
      date: "2028-03-10",
      status: "Delivered",
      market: "ES/PT",
      price: 10,
      notes: "e2e-close-movement",
    });
    expect(ins.error).toBeNull();
    try {
      await page.goto("/year-close");
      await expect(page.getByTestId("step-review")).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId("undo-close")).toHaveCount(0);
    } finally {
      await a.from("sales").delete().eq("notes", "e2e-close-movement");
    }
  });
});
