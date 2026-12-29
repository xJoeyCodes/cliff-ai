import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";

test("Mercury customer and team share a feature discussion", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(160000);
  const customer = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  const handle = "demo_" + randomBytes(4).toString("hex");
  const subject = "Export order history " + handle;
  const button = (label: string) =>
    customer.getByRole("button", { name: label });
  try {
    await customer.goto("/");
    await customer.locator('a[href="/mercury"]').click();
    await button("First visit").click();
    await customer.locator("[name=handle]").fill(handle);
    await customer
      .locator("[name=password]")
      .fill(randomBytes(12).toString("hex"));
    await button("Create account").click();
    await button("New request").click();
    await button("Suggest a feature").click();
    await customer.locator("[name=subject]").fill(subject);
    await customer
      .locator("[name=body]")
      .fill("Can I download my orders as a spreadsheet?");
    await button("Continue").click();
    await button("Send request").click();
    await expect(customer.locator(".replybox")).toBeVisible({ timeout: 15000 });
    await page.goto("/inbox");
    if (process.env.CLIFF_ENGINEER_TOKEN) {
      await page
        .locator("aside")
        .first()
        .getByRole("button", { name: "Sign in" })
        .click();
      await page
        .locator("[role=dialog] input[type=password]")
        .fill(process.env.CLIFF_ENGINEER_TOKEN);
      await page.locator("[role=dialog] form button").click();
    }
    await page
      .locator('a[href^="/inbox/"]')
      .filter({ hasText: subject })
      .first()
      .click();
    async function send(mode: string, body: string) {
      if (mode !== "reply") {
        await page.getByLabel("Conversation actions").click();
        await page
          .locator(".chatActions button")
          .filter({
            hasText: mode === "note" ? "Internal note" : "Accept for planning",
          })
          .click();
      }
      await page.locator(".replybox textarea").fill(body);
      await page.locator(".replybox button").last().click();
      await expect(
        page.locator(".discussion").getByText(body, { exact: true }).first(),
      ).toBeVisible({
        timeout: 24000,
      });
    }
    await send("note", "Discuss CSV scope internally");
    await send("reply", "Would CSV work for you?");
    await expect(
      customer
        .locator(".discussion")
        .getByText("Would CSV work for you?")
        .first(),
    ).toBeVisible({ timeout: 24000 });
    await expect(
      customer.locator(".discussion").getByText("Discuss CSV scope internally"),
    ).toHaveCount(0);
    await customer.locator(".replybox textarea").fill("CSV works for me.");
    await customer.locator(".replybox button").last().click();
    await expect(
      page.locator(".discussion").getByText("CSV works for me.").first(),
    ).toBeVisible({
      timeout: 24000,
    });
    await send("accept", "Accepted for investigation.");
    await expect(
      customer
        .locator(".discussion")
        .getByText("Accepted for investigation.")
        .first(),
    ).toBeVisible({ timeout: 24000 });
    await expect(customer.locator(".replybox textarea")).toHaveValue("");
    expect(
      await customer.locator(".replybox").evaluate((el) => el.clientHeight),
    ).toBeLessThanOrEqual(48);
    await customer.reload();
    await expect(customer.locator(".replybox")).toBeVisible({ timeout: 35000 });
    await expect(
      customer.locator(".discussion").getByText("Discuss CSV scope internally"),
    ).toHaveCount(0);
    await expect(
      customer.locator(".discussion").getByText("CSV works for me.").first(),
    ).toBeVisible({
      timeout: 24000,
    });
    expect(
      await customer.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  } finally {
    await customer.close();
  }
});
