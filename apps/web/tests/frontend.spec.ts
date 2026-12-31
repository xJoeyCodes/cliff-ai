import { test, expect, type Page } from "@playwright/test";

const ticketId = "7".repeat(32);
const now = "2026-02-12T11:20:01.020Z";
const subject = "Saved address fails at checkout";
const customer = "river";
const ticket = {
  id: ticketId,
  kind: "problem",
  subject,
  status: "open",
  updated: now,
  author: customer,
  sender: "customer",
  last: "A valid postal code is rejected",
  sequence: 2,
  progress: null,
};
async function checkWidth(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
}

test("customer can send the essentials in one step and keep optional answers when going back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  let submitted: unknown;
  await page.route("**/api/portal/mercury/threads**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      submitted = request.postDataJSON();
      return route.fulfill({ status: 201, json: { id: ticketId } });
    }
    return route.fulfill({
      json: new URL(request.url()).pathname.endsWith(ticketId)
        ? {
            ...ticket,
            messages: [
              {
                id: 2,
                sender: "customer",
                created: now,
                type: "report",
                body: ticket.last,
              },
            ],
          }
        : { name: customer, items: submitted ? [ticket] : [] },
    });
  });
  await page.goto("/mercury");
  await page.getByRole("button", { name: "New request" }).click();
  await page.locator('[name="subject"]').fill(subject);
  await page.locator("[name=body]").fill(ticket.last);
  const send = page.getByRole("button", { name: "Send request" });
  await expect(send).toBeEnabled();
  await checkWidth(page);
  await page.getByRole("button", { name: "Add details" }).click();
  await page.locator("textarea").last().fill("Mercury checkout");
  await page.getByRole("button", { name: "Edit request" }).click();
  await expect(page.locator("[name=body]")).toHaveValue(ticket.last);
  await page.getByRole("button", { name: "Add details" }).click();
  await expect(page.locator("textarea").last()).toHaveValue("Mercury checkout");
  await page.getByRole("button", { name: "Edit request" }).click();
  await send.click();
  await expect(page.locator(".discussion")).toContainText(ticket.last, {
    timeout: 18000,
  });
  expect(submitted).toMatchObject({
    subject,
    body: ticket.last,
    kind: "problem",
    context: "Mercury checkout",
  });
  await checkWidth(page);
});

test("Inbox keeps its filter when a conversation is opened at desktop and mobile widths", async ({
  page,
}) => {
  const populated = {
    id: ticketId,
    description: subject,
    conversation: ticket,
    created: now,
    investigations: [],
  };
  const token = "playwright-only-operator";
  await page.route("**/api/**", async (route) => {
    const key = new URL(route.request().url()).pathname.slice(5);
    const response: Record<string, unknown> = {
      session: { capability: "engineer", scopes: ["delivery"] },
      tickets: [populated],
      ["tickets/" + ticketId]: populated,
      ["desk/" + ticketId]: {
        ...ticket,
        messages: [
          {
            id: 2,
            sender: "customer",
            created: now,
            type: "report",
            body: ticket.last,
          },
        ],
      },
    };
    if (route.request().method() !== "GET") return route.abort();
    await route.fulfill({ json: response[key] ?? [] });
  });
  await page.setViewportSize({ width: 1360, height: 850 });
  await page.goto("/inbox");
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await page.locator("input[type=password]").fill(token);
  await page.locator("[role=dialog] form button").click();
  const search = page.getByLabel("Search inbox");
  await expect(search).toBeVisible();
  await page.locator("main h1").click();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("Checkout");
  await page
    .getByLabel("Inbox filter", { exact: true })
    .selectOption("problem");
  const row = page.locator("a[href='/inbox/" + ticketId + "']").first();
  await expect(row).toContainText(/Needs reply|Needs a reply/i);
  await row.click();
  await expect(page.locator(".teamMail textarea")).toBeVisible({
    timeout: 20000,
  });
  await expect(row).toBeVisible();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Breadcrumb" })
      .getByRole("link", { name: "Inbox" }),
  ).toHaveAttribute("href", "/inbox");
  await page.getByRole("button", { name: "Engineering details" }).click();
  await expect(page.locator(".workbench")).toBeVisible();
  await page.getByRole("button", { name: "Hide details" }).click();
  await checkWidth(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(row).toBeHidden();
  await checkWidth(page);
  await page.locator(".backInbox").click();
  await expect(search).toHaveValue("Checkout");
  await expect(page.getByLabel("Inbox filter", { exact: true })).toHaveValue(
    "problem",
  );
  await page.getByRole("button", { name: "Clear inbox filters" }).click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
});
