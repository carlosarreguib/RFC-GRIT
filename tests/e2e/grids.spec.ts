import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { pageFor, saveSession } from "./session";
import { runEngine, type EngineResult } from "../../src/engine";
import { loadEngineInput } from "../../src/lib/data/load-engine-input";
import type { Database } from "../../src/types/database";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

const STATE = {
  comercial: "test-results/auth-grids-comercial.json",
  consulta: "test-results/auth-grids-consulta.json",
};

test.describe("Excel-like grids (real Supabase project; test data is removed afterwards)", () => {
  test.skip(!URL || !SECRET, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");

  const stamp = Date.now();
  const tag = `e2e-grid-${stamp}`;
  const password = `Pw-${randomUUID()}`;
  const emails = {
    comercial: `e2e-grid-comercial-${stamp}@example.com`,
    consulta: `e2e-grid-consulta-${stamp}@example.com`,
  };
  const admin = () =>
    createClient<Database>(URL!, SECRET!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

  /** The engine as the app sees it (December 2026 as "today" keeps results stable). */
  const engine = async (): Promise<EngineResult> =>
    runEngine(await loadEngineInput(admin()), { currentMonth: "2026-12-01" });
  const yfJuneSalesT = (r: EngineResult) =>
    r.rfc.rows.find((x) => x.def.key === "R-1234yf")!.months[5]!.salesConfirmed ?? 0;

  test.use({ storageState: STATE.comercial });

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
        .update({ role: role as "comercial" | "consulta" })
        .eq("id", data.user.id);
    }
    await saveSession(browser, emails.comercial, password, STATE.comercial);
    await saveSession(browser, emails.consulta, password, STATE.consulta);
  });

  test.afterAll(async () => {
    const a = admin();
    // saves are debounced: a late save could land after the first delete, so delete twice
    await a.from("sales").delete().like("notes", `${tag}%`);
    await new Promise((r) => setTimeout(r, 1500));
    await a.from("sales").delete().like("notes", `${tag}%`);
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) {
      if (u.email?.startsWith("e2e-grid-") && u.email.includes(String(stamp)))
        await a.auth.admin.deleteUser(u.id);
    }
  });

  const line = (cells: Record<number, string>) =>
    Array.from({ length: 19 }, (_, i) => cells[i] ?? "").join("\t");

  test("a sales rep pastes 3 lines: the invalid one stays marked, the valid ones are saved and the engine reflects them", async ({
    page,
  }) => {
    const before = yfJuneSalesT(await engine());

    await page.goto("/sales");
    await expect(page.locator(".dsg-container")).toBeVisible();
    await expect(page.getByRole("button", { name: "Añadir fila" })).toBeVisible();

    const { data: buyer } = await admin()
      .from("companies")
      .select("name")
      .in("role", ["Customer", "Both"])
      .limit(1)
      .single();
    // columns: type, rep, date, product, recl., qty, market, customer, price, incoterm, status, prob, 5×%EU, %aerosol, notes
    const common = {
      0: "Sale",
      1: "FM",
      3: "R-1234yf",
      4: "No",
      6: "ES/PT",
      7: buyer!.name,
      9: "DAP",
      10: "Delivered",
    };
    const text = [
      line({ ...common, 2: "15/06/2027", 5: "1.000", 8: "12,5", 18: `${tag}-a` }),
      line({ ...common, 2: "16/06/2027", 5: "2000", 8: "13,0", 18: `${tag}-b` }),
      line({ ...common, 2: "31/02/2027", 3: "R-NOEXISTE", 5: "500", 8: "11", 18: `${tag}-c` }), // bad date + unknown product
    ].join("\n");

    await page.getByRole("button", { name: "Pegar desde Excel" }).click();
    await page.getByTestId("paste-textarea").fill(text);
    const preview = page.getByTestId("paste-preview");
    await expect(preview).toContainText("2 válidas · 1 con errores");
    await expect(preview).toContainText("Producto: no existe en las listas");
    await expect(preview).toContainText("Fecha");

    await page.getByRole("button", { name: /Importar 2 válidas/ }).click();
    await expect(page.getByText(/2 líneas guardadas\. 1 con errores/)).toBeVisible();
    await page.getByRole("button", { name: "Cerrar", exact: true }).click();

    // the invalid line is in the grid, in red, and was not saved
    await page.getByLabel("Buscar…").fill(tag);
    await expect(page.locator(".dsg-row")).toHaveCount(3 + 1 /* header */, { timeout: 15_000 });
    await expect(page.locator(".row-invalid")).toHaveCount(1);
    await expect(page.locator(".cell-error").first()).toBeVisible();
    await expect(page.getByText("1 con errores (sin guardar)")).toBeVisible();

    // saves are debounced: wait until both valid lines are in the database, the invalid one never is
    const savedRows = async () =>
      (
        await admin().from("sales").select("qty, notes").like("notes", `${tag}%`).order("notes")
      ).data?.map((r) => [r.notes, r.qty]);
    await expect.poll(savedRows, { timeout: 20_000 }).toEqual([
      [`${tag}-a`, 1000],
      [`${tag}-b`, 2000],
    ]);

    // the engine (what the RFC shows) sees +3 t of confirmed sales of R-1234yf in June 2027
    const after = yfJuneSalesT(await engine());
    expect(after - before).toBeCloseTo(3, 6);
  });

  test("editing a cell saves the row; a change made by someone else is reported as a conflict", async ({
    page,
  }) => {
    await page.goto("/sales");
    await page.getByLabel("Buscar…").fill(`${tag}-a`);
    const row = page.locator(".dsg-row:not(.dsg-row-header)").first();
    await expect(row).toBeVisible();

    // qty is the 6th editable column (+1 for the gutter cell)
    const qty = row.locator(".dsg-cell").nth(6);
    await qty.dblclick();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("1500");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Todo guardado")).toBeVisible({ timeout: 15_000 });
    const edited = await admin().from("sales").select("qty").eq("notes", `${tag}-a`).single();
    expect(edited.data?.qty).toBe(1500);

    // somebody else edits the same row (a different updated_at) …
    await admin().from("sales").update({ price: 99 }).eq("notes", `${tag}-a`);
    // … and our next edit, based on the old version, must not overwrite it
    await qty.dblclick();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("1700");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("alert").filter({ hasText: "Otro usuario ha modificado esta fila" }),
    ).toBeVisible({ timeout: 15_000 });
    const still = await admin().from("sales").select("qty, price").eq("notes", `${tag}-a`).single();
    expect(still.data).toMatchObject({ qty: 1500, price: 99 });
  });

  test("deleting asks for confirmation", async ({ page }) => {
    await page.goto("/sales");
    await page.getByLabel("Buscar…").fill(`${tag}-b`);
    const row = page.locator(".dsg-row:not(.dsg-row-header)").first();
    await expect(row).toBeVisible();
    await row.locator(".dsg-cell").nth(3).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Borrar fila" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("¿Borrar 1 fila(s)?");
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    expect((await admin().from("sales").select("id").eq("notes", `${tag}-b`)).data).toHaveLength(1);

    await row.locator(".dsg-cell").nth(3).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Borrar fila" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
    await expect
      .poll(
        async () => (await admin().from("sales").select("id").eq("notes", `${tag}-b`)).data?.length,
      )
      .toBe(0);
  });

  test("permissions: a sales rep can't edit purchases; a read-only user can't edit anything", async ({
    page,
    browser,
  }) => {
    await page.goto("/purchases");
    await expect(page.locator(".dsg-container")).toBeVisible();
    await expect(page.getByRole("button", { name: "Añadir fila" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Pegar desde Excel" })).toHaveCount(0);
    await expect
      .poll(() => page.locator(".dsg-cell.cell-off").count(), { timeout: 20_000 })
      .toBeGreaterThan(5); // editable columns are greyed out

    const { page: ro, close } = await pageFor(browser, STATE.consulta);
    await ro.goto("/sales");
    await expect(ro.locator(".dsg-container")).toBeVisible();
    await expect(ro.getByRole("button", { name: "Añadir fila" })).toHaveCount(0);
    await close();
  });
});
