import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";

test("authenticated intake, launch and replay through the real operator", async ({
  page,
}) => {
  test.setTimeout(160000);
  const secret = process.env.CLIFF_ENGINEER_TOKEN;
  if (!secret) throw Error("Supply the local engineer token");
  const marker = "Browser check " + randomBytes(4).toString("hex");
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.name));
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/"))
      console.log(
        r.request().method(),
        new URL(r.url()).pathname.replace(/[0-9a-f]{32}/g, "<id>"),
        r.status(),
      );
  });
  const signin = async () => {
    await page
      .locator("aside")
      .first()
      .getByRole("button", { name: "Sign in" })
      .click();
    await page.locator("[role=dialog] input[type=password]").fill(secret);
    await page.locator("[role=dialog] form button").click();
    await expect(
      page.locator("aside").first().getByRole("button", { name: "Sign out" }),
    ).toBeVisible({ timeout: 20000 });
  };
  await page.goto("/new");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/workspace-intake.png" });
  await page.setViewportSize({ width: 1360, height: 850 });
  await signin();
  const issue =
    marker +
    ": Mercury refuses the saved address when I submit checkout. Depot succeeds.";
  await page.locator("textarea[name=description]").fill(issue);
  await page.locator("details summary").first().click();
  await page
    .locator("details textarea")
    .first()
    .fill("A valid saved postal code should be accepted.");
  await page
    .locator("details textarea")
    .last()
    .fill(
      "Put one notebook in the bag, choose the first saved address, submit.",
    );
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await page.getByRole("link", { name: "Open ticket" }).click();
  await page
    .getByRole("main")
    .getByText(marker, { exact: false })
    .first()
    .waitFor();
  await page.locator("main select").first().selectOption("delivery");
  await page.getByRole("button", { name: "Start investigation" }).click();
  const receipt = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && r.url().endsWith("/investigations"),
  );
  await page.getByRole("button", { name: "Confirm investigation" }).click();
  const { id } = await (await receipt).json();
  await expect(page).toHaveURL("/investigations/" + id, { timeout: 25000 });
  const activity = page.getByRole("region", { name: "Activity history" });
  await expect(activity).toContainText(/running|queued/, { timeout: 35000 });
  console.log("Recorded events", (await activity.innerText()).slice(0, 420));
  await expect(page.getByText(/investigation failed/i).first()).toBeVisible({
    timeout: 45000,
  });
  await expect(activity).toContainText("provider configuration");
  await expect(
    page.getByRole("button", { name: /Approve repair|Release to Mercury/ }),
  ).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: "test-results/operator-real.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/operator-small.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.setViewportSize({ width: 1300, height: 825 });
  await page.reload();
  await signin();
  await expect(activity).toContainText(/running|queued/, { timeout: 35000 });
  await page.getByRole("navigation").getByText("Inbox").click();
  await page.locator("input[type=search]").fill(marker);
  await page.locator("[role=search] button").click();
  await expect(
    page.locator("a.record").filter({ hasText: marker }),
  ).toBeVisible({ timeout: 20000 });
  await page.getByRole("navigation").getByText("Releases").click();
  await expect(page.getByText(/No releases recorded/i)).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator("main code").first()).toHaveText(/^[0-9a-f]{64}$/, {
    timeout: 30000,
  });
  await expect(
    page.getByRole("heading", { name: "Local Mercury" }),
  ).toBeVisible({ timeout: 22000 });
  console.log(
    "Mercury history view",
    (await page.getByRole("main").innerText()).slice(-190),
  );
  const support = process.env.CLIFF_SUPPORT_TOKEN;
  if (!support) throw new Error("Support access required for permission check");
  await page
    .getByRole("complementary")
    .first()
    .getByRole("button", { name: "Sign out" })
    .click();
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await page.locator("[role=dialog] input[type=password]").fill(support);
  await page.locator("[role=dialog] form button").click();
  await expect(page.getByText(/Engineer access required/i).first()).toBeVisible(
    { timeout: 20000 },
  );
  await page.getByRole("navigation").getByText("Inbox").click();
  await page.locator("a.record").filter({ hasText: marker }).click();
  await expect(
    page.getByRole("heading", { name: "Investigation scope" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start investigation" }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});
