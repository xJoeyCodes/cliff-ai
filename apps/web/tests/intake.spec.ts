import { expect, test } from "@playwright/test";

test("submit a defect", async ({ page }) => {
  await page.route("**/api/tickets", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      description: "Save fails",
    });
    await route.fulfill({ status: 201, json: { id: "demo" } });
  });
  await page.goto("/new");
  await page.getByLabel("What went wrong?").fill("Save fails");
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page.getByRole("status")).toContainText("Ticket saved · demo");
});
