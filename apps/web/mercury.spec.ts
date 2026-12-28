import { test, expect } from "@playwright/test";

test("Mercury depot purchase", async ({ page }) => {
  await page.goto("http://127.0.0.1:8101");
  await page.getByPlaceholder("Search products").fill("Brass");
  await page.getByText("Apply").click();
  await expect(page.locator("#products article")).toHaveCount(1);
  await expect(page.locator("#products")).toContainText("Brass pen");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Saved address").selectOption("depot");
  await page.locator("#pay").filter({ hasText: "$24" }).click();
  await expect(page.locator("output")).toContainText("Order confirmed");
});
