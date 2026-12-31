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
    await expect(button("Send request")).toBeEnabled();
    await button("Add details").click();
    await customer.locator("textarea").last().fill("In order history");
    await button("Edit request").click();
    await expect(customer.locator("[name=body]")).toHaveValue(
      "Can I download my orders as a spreadsheet?",
    );
    await button("Add details").click();
    await expect(customer.locator("textarea").last()).toHaveValue(
      "In order history",
    );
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
    const search = page.getByRole("searchbox", { name: "Search inbox" });
    await search.fill(subject);
    await page
      .getByLabel("Inbox filter", { exact: true })
      .selectOption("feature");
    const match = page
      .locator('a[href^="/inbox/"]')
      .filter({ hasText: subject })
      .first();
    await expect(match).toHaveAttribute("data-unread", "true", {
      timeout: 25000,
    });
    await match.click();
    await expect(page.locator(".teamMail textarea")).toBeVisible({
      timeout: 25000,
    });
    await expect(match).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".inboxScroll")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 840 });
    await expect(page.locator(".inboxScroll")).toBeHidden();
    await page.locator(".backInbox").click();
    await expect(search).toHaveValue(subject);
    await expect(page.getByLabel("Inbox filter", { exact: true })).toHaveValue(
      "feature",
    );
    await expect(match).not.toHaveAttribute("data-unread", "true");
    await match.click();
    await page.setViewportSize({ width: 1360, height: 850 });
    await expect(page.locator(".teamMail textarea")).toBeVisible({
      timeout: 25000,
    });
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
      const field = page.locator(".teamMail textarea");
      await expect(field).toHaveAccessibleName(
        mode === "note" ? "Internal note" : "Message",
      );
      await field.fill(body);
      await expect(field).toHaveValue(body);
      await page.locator(".teamMail button[type=submit]").last().click();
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

test("verified update uses the same request when a customer reopens it", async ({
  page,
}) => {
  test.setTimeout(135000);
  const id = "a".repeat(32);
  const stamp = new Date().toISOString();
  const entry = {
    id,
    kind: "problem",
    subject: "Checkout rejects the address",
    status: "open",
    updated: stamp,
    author: "river",
    sender: "engineer",
    last: "Please retest your saved address",
    sequence: 2,
    progress: "Fix available",
    can_confirm: true,
  };
  const messages = [
    {
      id: 1,
      body: "The address is valid.",
      sender: "customer",
      created: stamp,
      type: "report",
    },
    {
      id: 2,
      body: entry.last,
      sender: "engineer",
      created: stamp,
      type: "verified",
    },
  ];
  let confirmed = false;
  await page.route("**/api/portal/mercury/threads**", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "POST") {
      expect(url.pathname).toBe(
        "/api/portal/mercury/threads/" + id + "/confirmation",
      );
      expect(req.postDataJSON()).toEqual({ fixed: false, sequence: 2 });
      confirmed = true;
      Object.assign(entry, {
        can_confirm: false,
        sequence: 3,
        progress: "Reopened for engineering",
        sender: "customer",
        last: "Still happening.",
      });
      messages.push({
        id: 3,
        body: entry.last,
        sender: "customer",
        type: "reopened",
        created: stamp,
      });
      return route.fulfill({ status: 201, json: { id } });
    }
    return route.fulfill({
      json: url.pathname.endsWith(id)
        ? { ...entry, messages }
        : { name: "river", items: [entry] },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/mercury", {
    waitUntil: "domcontentloaded",
    timeout: 85000,
  });
  await page
    .locator("aside button")
    .filter({ hasText: entry.subject })
    .first()
    .click();
  await expect(page.locator('a[href="/shop"]')).toBeVisible();
  await expect(page.locator(".customerNext button")).toHaveCount(2);
  await page.locator(".customerNext button").last().click();
  await expect(page.locator(".discussion")).toContainText("Still happening.");
  await expect(page.locator(".discussion")).toContainText(
    "The address is valid.",
  );
  await expect(page.locator(".customerNext button")).toHaveCount(0);
  expect(confirmed).toEqual(true);
});

test("ticket connects its checks, review decision and release history", async ({
  page,
}) => {
  test.setTimeout(135000);
  const key = "7".repeat(32),
    run = "8".repeat(32),
    release = "9".repeat(32);
  const created = new Date().toISOString();
  let phase = "awaiting_engineer_review";
  const conversation = {
    id: key,
    kind: "problem",
    subject: "Cart loses my address",
    status: "open",
    updated: created,
    author: "river",
    sender: "customer",
    last: "Try my saved address",
    sequence: 4,
    progress: "Under review",
  };
  const entry = () => ({
    id: key,
    description: conversation.last,
    conversation,
    created,
    investigations: [
      {
        id: run,
        ticket: key,
        state: phase,
        created,
        scope: "delivery",
        simulated: false,
      },
    ],
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice(5);
    if (req.method() !== "GET") return route.abort();
    const responses: Record<string, unknown> = {
      session: { capability: "engineer", scopes: ["delivery"] },
      tickets: [entry()],
      ["tickets/" + key]: entry(),
      ["desk/" + key]: {
        ...conversation,
        messages: [
          {
            id: 4,
            body: conversation.last,
            sender: "customer",
            created,
            type: "report",
          },
        ],
      },
      ["investigations/" + run + "/tests"]: [
        "run_regression_test",
        "run_existing_tests",
      ].map((operation, position) => ({
        position,
        observation: {
          operation,
          exit_code: 0,
          output: "passed",
          classification: "ok",
        },
      })),
      releases: [
        {
          id: release,
          run,
          state: "verified",
          created,
          candidate: "fixture",
          previous: "fixture",
          actor: "fixture",
          detail: "fixture",
        },
      ],
    };
    await route.fulfill({ json: responses[path] ?? [] });
  });
  await page.setViewportSize({ width: 1420, height: 862 });
  async function open() {
    await page.goto("/inbox/" + key, {
      waitUntil: "domcontentloaded",
      timeout: 85000,
    });
    const auth = page
      .getByRole("main")
      .getByRole("button", { name: "Sign in" });
    if (await auth.isVisible()) {
      await auth.click();
      await page
        .locator("[role=dialog] input[type=password]")
        .fill("fixture-only-browser-identity");
      await page.locator("[role=dialog] form button").click();
    }
    await expect(page.locator(".teamMail textarea")).toBeVisible({
      timeout: 35000,
    });
  }
  await open();
  await expect(page.locator(".runAction a").first()).toHaveAttribute(
    "href",
    "/reviews/" + run,
  );
  await expect(page.locator(".latestRun")).toContainText("passed");
  await page.locator(".workToggle").click();
  await expect(
    page.locator(".workbench a[href='/investigations/" + run + "']"),
  ).toBeVisible();
  phase = "verified";
  conversation.sender = "engineer";
  conversation.progress = "Fix available";
  await open();
  await expect(
    page.locator(".latestRun a[href='/releases/" + release + "']"),
  ).toBeVisible({ timeout: 20000 });
});
