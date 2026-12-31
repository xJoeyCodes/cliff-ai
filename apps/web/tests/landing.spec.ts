import { test, expect } from "@playwright/test";
test("Cliff explains the repair offline and opens both workspaces", async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route("**/api/**", (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: /Try demo/i });
  for (const button of await trigger.all()) {
    await button.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveAttribute("href", "/mercury");
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toHaveAttribute("href", "/inbox");
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    await button.click();
    await page.locator("h1").click();
    await expect(button).toHaveAttribute("aria-expanded", "false");
  }
  await expect(trigger).toHaveCount(2);
  for (const path of [
    "/shop",
    "/mercury",
    "/inbox",
    "#top",
    "#how",
    "#engineers",
  ])
    await expect(page.locator('a[href="' + path + '"]').first()).toBeVisible();
  await page.getByRole("button", { name: /Watch Cliff work/i }).click();
  const tour = page.locator("#how");
  const action = (name: string) =>
    tour.getByRole("button", { name, exact: true });
  await action("Pause").click();
  await action("Next").click();
  await expect(tour).toContainText("422");
  await expect(tour).toContainText("Live Mercury");
  await expect(tour).toContainText("Isolated copy");
  await action("Next").click();
  await action("Original").click();
  await expect(tour.locator("pre code")).not.toContainText("postalCode");
  await action("Proposed").click();
  await expect(tour.locator("pre code")).toContainText("postalCode");
  await action("Next").click();
  await expect(tour).toContainText(/Awaiting engineer review/i);
  await action("Replay").click();
  await action("Pause").click();
  await action("Next").click();
  await action("Previous").click();
  await expect(tour).toContainText("Studio");
  expect(calls).toEqual([]);
});
test("responsive walkthrough keeps scrolling inside the editor", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Switch theme" }).click();
  const theme = await page.locator("html").getAttribute("data-theme");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme!);
  for (const width of [1440, 1280, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const title = await page.locator("#how .window").boundingBox();
    const panes = await page.locator("#how .panes").boundingBox();
    expect(panes!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);
    if (width === 390) await expect(page.locator("header nav")).toBeHidden();
    for (const step of await page.locator("#how button[aria-pressed]").all()) {
      if (await step.isVisible()) await step.click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
  await page.getByRole("button", { name: /Inspect the repair/i }).click();
  const file = page.getByLabel("Sandbox file");
  await file.selectOption({ index: 1 });
  await expect(page.locator("#how")).toContainText("8001");
  await file.selectOption({ index: 0 });
  await expect(page.locator("#how pre code")).toBeVisible();
});
