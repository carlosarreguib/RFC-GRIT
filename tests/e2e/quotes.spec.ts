import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Download, type Page } from "@playwright/test";
import { pdfPages } from "../unit/export-helpers";
import type { Database } from "../../src/types/database";
import { n } from "./expected";
import { pageFor, saveSession } from "./session";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const STATE = {
  comercial: "test-results/auth-quote-comercial.json",
  consulta: "test-results/auth-quote-consulta.json",
};

/** Phase 12 acceptance: calculator → draft offer → confirmed offer = Quotation sale. */
test.describe("Quotation tool (real data)", () => {
  test.skip(!URL || !SECRET, "needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY");

  const stamp = Date.now();
  const tag = `e2e-quote-${stamp}`;
  const password = `Pw-${randomUUID()}`;
  const emails = {
    comercial: `e2e-quote-comercial-${stamp}@example.com`,
    consulta: `e2e-quote-consulta-${stamp}@example.com`,
  };
  const admin = () =>
    createClient<Database>(URL!, SECRET!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

  // expected R-410A figures from the live cost table (DOMAIN_RULES §12)
  let expected: {
    cost: number;
    fee: number;
    tco2: number;
    customer: string;
    option: string;
  } | null = null;

  test.use({ storageState: STATE.comercial });

  test.beforeAll(async ({ browser }) => {
    const a = admin();
    const [product, settings, customer] = await Promise.all([
      a.from("products").select("id, gwp_ar4").eq("name", "R-410A").single(),
      a.from("settings").select("quota_fee_eur_per_t").eq("id", 1).single(),
      a
        .from("companies")
        .select("name, market")
        .in("role", ["Customer", "Both"])
        .not("market", "is", null)
        .order("name")
        .limit(1)
        .single(),
    ]);
    const cost = product.data
      ? await a
          .from("quote_costs")
          .select("cost_eu, cost_cn")
          .eq("product_id", product.data.id)
          .maybeSingle()
      : null;
    const c = cost?.data;
    if (product.data && c?.cost_eu != null && c.cost_cn != null && customer.data) {
      const p = 0; // every line starts at 0 % CN
      const gwp = product.data.gwp_ar4 ?? 0;
      expected = {
        cost: (1 - p) * c.cost_eu + p * c.cost_cn,
        fee: (gwp * (settings.data?.quota_fee_eur_per_t ?? 3)) / 1000,
        tco2: (2080 * gwp * p) / 1000,
        customer: customer.data.name,
        option: `${customer.data.name} · ${customer.data.market}`,
      };
    }

    for (const [role, email] of Object.entries(emails)) {
      const { data, error } = await a.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error) throw error;
      await a
        .from("profiles")
        .update({ role: role as "comercial" | "consulta" })
        .eq("id", data.user.id);
    }
    await saveSession(browser, emails.comercial, password, STATE.comercial);
    await saveSession(browser, emails.consulta, password, STATE.consulta);
  });

  test.afterAll(async () => {
    const a = admin();
    const { data: quotes } = await a
      .from("quotes")
      .select("id, quote_lines(sale_id)")
      .eq("notes", tag);
    for (const q of quotes ?? []) {
      const sales = (q.quote_lines ?? []).map((l) => l.sale_id).filter(Boolean) as string[];
      if (sales.length) await a.from("sales").delete().in("id", sales);
      await a.from("quotes").delete().eq("id", q.id);
    }
    const { data } = await a.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) {
      if (u.email?.startsWith("e2e-quote-") && u.email.includes(String(stamp)))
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

  test("comercial: R-410A line, draft PDF and confirmation into a Quotation sale", async ({
    page,
  }) => {
    test.skip(!expected, "R-410A has no EU and CN cost in quote_costs (run the local seed)");
    const e = expected!;
    await page.goto("/quotes");
    await page.getByTestId("quote-customer").selectOption({ label: e.option });
    await page.getByLabel(/Notas para el cliente/).fill(tag);
    const line = page.getByTestId("quote-line-0");
    await line.getByTestId("quote-product").selectOption("R-410A");
    await line.getByTestId("quote-qty").fill("2080");
    const finalPrice = Math.round((30 + e.fee) * 100) / 100;
    await line.getByTestId("quote-price").fill(n(finalPrice, 2));

    await expect(line.getByTestId("quote-costKg")).toHaveText(n(e.cost, 2));
    await expect(line.getByTestId("quote-feeKg")).toHaveText(n(e.fee, 2));
    await expect(line.getByTestId("quote-tco2eq")).toHaveText(n(e.tco2, 0));

    const pdf = await download(page, () => page.getByTestId("quote-pdf").click());
    expect(pdf.buf.subarray(0, 5).toString()).toBe("%PDF-");
    const text = (await pdfPages(pdf.buf)).join("\n");
    for (const s of [
      "Oferta",
      "Borrador",
      "EXW Avinyó",
      e.customer,
      "R-410A",
      n(2080 * finalPrice, 0),
    ])
      expect(text).toContain(s);

    // the same draft in English: every label of the document follows the offer's language
    await page.getByLabel("Idioma de la oferta").selectOption("en");
    const pdfEn = await download(page, () => page.getByTestId("quote-pdf").click());
    const textEn = (await pdfPages(pdfEn.buf)).join("\n");
    for (const s of ["Quotation", "Draft", "Price DAP", "The price includes the EU Quota Fee"])
      expect(textEn).toContain(s);
    expect(textEn).not.toContain("Oferta");
    await page.getByLabel("Idioma de la oferta").selectOption("es");

    await page.getByTestId("quote-confirm").click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirmar" }).click();
    const done = page.getByTestId("quote-done");
    await expect(done).toBeVisible({ timeout: 30_000 });
    const number = /Q-\d{4}-\d{4}/.exec(await done.innerText())![0];

    const { data: q } = await admin()
      .from("quotes")
      .select("number, quote_lines(sale_id, sales(status, price, qty, notes))")
      .eq("notes", tag)
      .single();
    expect(q!.number).toBe(number);
    const sale = q!.quote_lines[0]!.sales!;
    expect(sale.status).toBe("Quotation");
    expect(sale.qty).toBe(2080);
    expect(sale.price).toBeCloseTo(finalPrice, 9);
    expect(sale.notes).toBe(`Oferta ${number}`);

    await page.goto("/quotes/offers");
    await expect(page.getByTestId(`offer-${number}`)).toContainText("Quotation");
  });

  test("consulta sees the calculator and costs read-only", async ({ browser }) => {
    const { page, close } = await pageFor(browser, STATE.consulta);
    await page.goto("/quotes");
    await expect(page.getByText("Solo admin y comercial pueden generar")).toBeVisible();
    await expect(page.getByTestId("quote-confirm")).toHaveCount(0);
    await expect(page.getByTestId("quote-pdf")).toHaveCount(0);
    await page.goto("/quotes/costs");
    await expect(page.getByText("Solo un administrador puede modificar los costes.")).toBeVisible();
    await expect(page.getByRole("button", { name: /Copiar/ })).toHaveCount(0);
    await close();
  });
});
