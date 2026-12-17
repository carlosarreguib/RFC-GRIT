import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { pageFor, saveSession } from "./session";
import type { Database } from "../../src/types/database";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;

const STATE = {
  admin: "test-results/auth-masters-admin.json",
  comercial: "test-results/auth-masters-comercial.json",
  consulta: "test-results/auth-masters-consulta.json",
};

test.describe("master data screens (real Supabase project; test data is removed afterwards)", () => {
  test.skip(!URL || !SECRET, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");

  const stamp = Date.now();
  const password = `Pw-${randomUUID()}`;
  const emails = {
    admin: `e2e-mst-admin-${stamp}@example.com`,
    comercial: `e2e-mst-comercial-${stamp}@example.com`,
    consulta: `e2e-mst-consulta-${stamp}@example.com`,
  };
  const company = `E2E Company ${stamp}`;
  const status = `E2E status ${stamp}`;
  const product = `E2E-${stamp}`;
  const admin = () =>
    createClient<Database>(URL!, SECRET!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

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
        .update({ role: role as "admin" | "comercial" | "consulta" })
        .eq("id", data.user.id);
    }
    for (const role of ["admin", "comercial", "consulta"] as const) {
      await saveSession(browser, emails[role], password, STATE[role]);
    }
  });

  test.afterAll(async () => {
    const a = admin();
    await a.from("companies").delete().like("name", `E2E Company ${stamp}%`);
    await a.from("statuses").delete().like("name", `E2E status ${stamp}%`);
    await a.from("products").delete().like("name", `E2E-${stamp}%`);
    await a.from("quotas").update({ quota_tco2eq: null }).eq("year", 2040);
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) {
      if (u.email?.startsWith("e2e-mst-") && u.email.includes(String(stamp)))
        await a.auth.admin.deleteUser(u.id);
    }
  });

  test("companies: a sales rep adds one, duplicates are refused, companies in use can't be deleted, read-only users can't edit", async ({
    browser,
  }) => {
    const { page, close: closeMain } = await pageFor(browser, STATE.comercial);
    await page.goto("/companies");
    await page.getByRole("button", { name: "Añadir" }).first().click();
    const draft = page.getByTestId("new-row");
    await draft.getByLabel("Nombre").fill(company);
    await draft.getByRole("button", { name: "Añadir" }).click();
    await expect(page.getByText("Guardado")).toBeVisible();

    await page.getByLabel("Buscar…").fill(company);
    await expect(page.getByLabel("Nombre").first()).toHaveValue(company);
    expect((await admin().from("companies").select("id").eq("name", company)).data).toHaveLength(1);

    // same name again → refused by the unique constraint
    await page.getByRole("button", { name: "Añadir" }).first().click();
    const dup = page.getByTestId("new-row");
    await dup.getByLabel("Nombre").fill(company);
    await dup.getByRole("button", { name: "Añadir" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Ya existe un registro con ese nombre" }),
    ).toBeVisible();

    // a company with sales can't be deleted: the customer of any existing sale
    const { data: someSale } = await admin()
      .from("sales")
      .select("customer_id")
      .not("customer_id", "is", null)
      .limit(1)
      .single();
    const { data: used } = await admin()
      .from("companies")
      .select("name")
      .eq("id", someSale!.customer_id!)
      .single();
    const usedName = used!.name;
    await page.getByLabel("Buscar…").fill(usedName);
    await page.getByRole("button", { name: "Borrar" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "No se puede borrar: está en uso" }),
    ).toBeVisible();
    expect((await admin().from("companies").select("id").eq("name", usedName)).data).toHaveLength(
      1,
    );

    // read-only role
    const { page: ro, close } = await pageFor(browser, STATE.consulta);
    await ro.goto("/companies");
    const roTable = ro.getByTestId("companies-table");
    await expect(roTable).toBeVisible();
    await expect(ro.getByRole("button", { name: "Añadir" })).toHaveCount(0);
    // read-only users see plain text, not inputs
    await expect(roTable.getByRole("cell", { name: usedName, exact: true })).toBeVisible();
    await expect(roTable.getByRole("textbox")).toHaveCount(0);
    await close();
    await closeMain();
  });

  test("settings: an admin edits a status and a quota, others see it read-only", async ({
    browser,
  }) => {
    const { page, close: closeMain } = await pageFor(browser, STATE.admin);
    await page.goto("/settings");
    const statuses = page.getByTestId("settings-statuses");
    await statuses.getByRole("button", { name: "Añadir" }).first().click();
    const draft = statuses.getByTestId("new-row");
    await draft.getByLabel("Estado").fill(status);
    await draft.getByLabel("Probabilidad (%)").fill("25");
    await draft.getByRole("button", { name: "Añadir" }).click();
    await expect(statuses.getByText("Guardado")).toBeVisible();
    const stored = await admin()
      .from("statuses")
      .select("probability, basis")
      .eq("name", status)
      .single();
    expect(stored.data).toMatchObject({ probability: 0.25, basis: "Pipeline" });

    // edit the probability of the new status
    await statuses.getByLabel("Buscar…").count(); // (no search box here)
    // the name is the key: it reads as text; Save only appears once the row has changes
    const row = statuses
      .locator("tbody tr")
      .filter({ has: page.getByRole("cell", { name: status, exact: true }) });
    await expect(row.getByRole("button", { name: "Guardar" })).toHaveCount(0);
    await row.getByLabel("Probabilidad (%)").fill("40");
    await row.getByRole("button", { name: "Guardar" }).click();
    await expect
      .poll(
        async () =>
          (await admin().from("statuses").select("probability").eq("name", status).single()).data
            ?.probability,
      )
      .toBe(0.4);

    // quota of 2040
    const quotas = page.getByTestId("settings-quotas");
    const q2040 = quotas
      .locator("tbody tr")
      .filter({ has: page.getByRole("cell", { name: "2040", exact: true }) });
    await q2040.getByLabel("Cuota (tCO2eq)").fill("12345");
    await q2040.getByRole("button", { name: "Guardar" }).click();
    await expect
      .poll(
        async () =>
          (await admin().from("quotas").select("quota_tco2eq").eq("year", 2040).single()).data
            ?.quota_tco2eq,
      )
      .toBe(12345);

    // an unused status can be deleted
    await row.getByRole("button", { name: "Borrar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
    await expect
      .poll(
        async () => (await admin().from("statuses").select("name").eq("name", status)).data?.length,
      )
      .toBe(0);

    const { page: ro, close } = await pageFor(browser, STATE.comercial);
    await ro.goto("/settings");
    await expect(
      ro.getByText("Solo un administrador puede modificar la configuración."),
    ).toBeVisible();
    await expect(ro.getByTestId("settings-statuses").getByRole("spinbutton")).toHaveCount(0);
    await expect(ro.getByTestId("settings-statuses").getByRole("button")).toHaveCount(0);
    await close();
    await closeMain();
  });

  test("products: an admin creates a product and edits its recipe (max 100 %, self % is the remainder)", async ({
    browser,
  }) => {
    const { page, close: closeMain } = await pageFor(browser, STATE.admin);
    await page.goto("/products");
    await page.getByRole("button", { name: "Añadir" }).first().click();
    const draft = page.getByTestId("new-row");
    await draft.getByLabel("Producto").fill(product);
    await draft.getByLabel("Categoría").selectOption("HC");
    await draft.getByRole("button", { name: "Añadir" }).click();
    await expect(page.getByText("Guardado")).toBeVisible();

    await page.getByLabel("Buscar…").fill(product);
    await page.getByRole("link", { name: /100 % →/ }).click();
    await expect(page.getByRole("heading", { name: product })).toBeVisible();

    await page.getByLabel("Añadir componente", { exact: true }).selectOption({ label: "R-134a" });
    await page.getByRole("button", { name: "Añadir", exact: true }).click();
    await page.getByLabel("Porcentaje R-134a").fill("30");
    await expect(page.getByTestId("self-pct")).toHaveText("70 %");
    await expect(page.getByTestId("recipe-total")).toHaveText("100 %");
    await page.getByRole("button", { name: "Guardar receta" }).click();
    await expect(page.getByText("Receta guardada.")).toBeVisible();
    const id = (await admin().from("products").select("id").eq("name", product).single()).data!.id;
    const saved = await admin().from("recipe_components").select("share").eq("product_id", id);
    expect(saved.data?.map((r) => r.share)).toEqual([0.3]);

    // above 100 %: refused, the save button is disabled
    await page.getByLabel("Porcentaje R-134a").fill("120");
    await expect(page.getByText("La suma de los componentes supera el 100 %.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar receta" })).toBeDisabled();
    await page.getByLabel("Porcentaje R-134a").fill("30");

    // deleting the product removes its recipe too
    await page.goto("/products");
    await page.getByLabel("Buscar…").fill(product);
    await page.getByRole("button", { name: "Borrar" }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Borrar" }).click();
    await expect
      .poll(
        async () => (await admin().from("products").select("id").eq("name", product)).data?.length,
      )
      .toBe(0);

    // read-only users see the recipe but can't change it
    const { page: ro, close } = await pageFor(browser, STATE.comercial);
    await ro.goto("/products");
    await expect(ro.getByRole("button", { name: "Añadir" })).toHaveCount(0);
    await expect(ro.getByTestId("products-table").getByRole("textbox")).toHaveCount(0);
    await close();
    await closeMain();
  });
});
