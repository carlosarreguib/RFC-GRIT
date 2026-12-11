import { expect, test } from "@playwright/test";

test("redirects to dashboard and shows the sidebar", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("navigation").getByRole("link")).toHaveCount(10);
});

test("switches language between es and en", async ({ page }) => {
  await page.goto("/purchases");
  await expect(page.getByRole("heading", { name: "Compras" })).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Purchases" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
