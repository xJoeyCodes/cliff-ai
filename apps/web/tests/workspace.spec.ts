import { expect, test } from "@playwright/test";

test.setTimeout(130000);
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(20000);
});

test("mobile navigation, saved appearance and keyboard focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/new");
  await page.getByRole("button", { name: "Switch theme" }).click();
  if (process.env.CLIFF_VISUAL_TEST && page.url().endsWith("/new")) {
    await page.screenshot({ path: "../../.venv/obsidian-small.png" });
  }
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "obsidian");
  const opener = page.getByLabel("Open navigation");
  await opener.click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("link", { name: "Investigations" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await opener.click();
  await sheet.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/, { timeout: 25000 });
  await expect(sheet).toHaveCount(0);
  const still = page.getByRole("checkbox", { name: /keep cliff core still/i });
  await still.check();
  await expect(page.locator("html")).toHaveAttribute("data-still", "");
  await page.reload();
  await expect(still).toBeChecked();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/new");
  await expect(page.locator(".core")).toHaveAttribute("data-visible", "");
  expect(
    await page
      .locator(".core")
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("preserve a draft after network failure and prevent empty templates", async ({
  page,
}) => {
  await page.route("**/api/tickets", (route) =>
    route.fulfill({ status: 503, json: { error: "service_failure" } }),
  );
  await page.goto("/new");
  const field = page.getByRole("textbox");
  await page.getByText("Use template").click();
  await page.getByText("Submit ticket").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "description",
  );
  await field.fill("The save button does nothing.");
  await page.getByText("Submit ticket").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    /could not/i,
  );
  await expect(field).toHaveValue("The save button does nothing.");
});

async function openReview(
  page: import("@playwright/test").Page,
  controls = false,
) {
  const id = "a".repeat(32);
  const url = "/investigations/" + id;
  const record = {
    id,
    ticket: id,
    state: "awaiting_engineer_review",
    scope: "delivery",
    created: "2025-11-20T14:00:00Z",
    simulated: true,
  };
  const ticket = {
    id,
    created: record.created,
    description: "Fixture: Checkout rejects a saved address",
    investigations: [record],
  };
  const observation = {
    operation: "fixture probe",
    output: "fixture output",
    classification: "assertion_failed",
    exit_code: 1,
  };
  const token = "test-only-local-credential";
  const responses: Record<string, unknown> = {
    "/mercury": {
      revision: null,
      run: null,
      baseline: "0".repeat(64),
      ready: false,
      busy: false,
    },
    "/session": { capability: "engineer", scopes: ["delivery"] },
    "/tickets": [ticket],
    ["/tickets/" + id]: ticket,
    [url]: record,
    [url + "/workspace"]: {
      source: "before\n    proposed\nafter\n",
      position: 1,
    },
    [url + "/review"]: {
      decision: null,
      stage: record.state,
      verified: false,
      report: {
        description: ticket.description,
        stage: record.state,
        provider: "playwright-simulation",
        execution: "simulation",
        baseline: "0".repeat(40),
        candidate: "1".repeat(64),
        proposed_causes: [{ cause: "Fixture cause", path: "demo.py" }],
        proposed_edits: [{ summary: "Test-only proposal", risk: "Synthetic" }],
      },
      change: {
        status: "pending",
        baseline: "0".repeat(40),
        revision: "1".repeat(64),
        digest: "2".repeat(64),
        proof: "3".repeat(64),
        diff: "--- a/demo.py\n+++ b/demo.py\n@@ -18 +18 @@\n-first\n+second",
      },
    },
    [url + "/evidence"]: { tools: [observation], artifacts: [] },
    [url + "/tests"]: [
      {
        position: 0,
        observation: { ...observation, output: "Baseline checkout rejected" },
      },
      ...["run_regression_test", "run_existing_tests"].map((operation, i) => ({
        position: i + 1,
        observation: {
          operation,
          exit_code: 0,
          classification: "ok",
          output: "Synthetic output",
          candidate: "1".repeat(64),
        },
      })),
      {
        position: 3,
        observation: {
          ...observation,
          output: "Older candidate failure",
          operation: "run_regression_test",
          candidate: "a".repeat(64),
        },
      },
    ],
  };
  const proposal = responses[url + "/review"] as {
    stage: string;
    verified: boolean;
    decision: unknown;
    report: { execution: string };
    change: { status: string };
  };
  if (controls) {
    // GET-only contract fixture. Never submit a decision or contact Mercury.
    record.simulated = false;
    proposal.report.execution = "live";
    proposal.verified = true;
    Object.assign(responses["/mercury"] as object, { ready: true });
  }
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    expect(request.method()).toBe("GET");
    expect(request.headers()["authorization"]).toBe("Bearer " + token);
    const path = new URL(request.url()).pathname.slice(4);
    if (path.endsWith("/events")) return route.fulfill({ status: 204 });
    expect(responses[path]).toBeTruthy();
    await route.fulfill({ json: responses[path] });
  });
  await page.goto("/inbox");
  await page.getByRole("main").getByRole("button", { name: "Sign in" }).click();
  await page.locator("input[type=password]").fill(token);
  await page.locator("[role=dialog] form button").click();
  await page.locator('a.record[href^="/inbox/"]').first().click();
  await expect(page).toHaveURL("/inbox/" + id, { timeout: 25000 });
  await page
    .getByRole("link", { name: "Reviews", exact: true })
    .first()
    .click();
  await page.locator('a.record[href^="/reviews/"]').first().click();
  await expect(page).toHaveURL("/reviews/" + id, { timeout: 25000 });
  await expect(page.locator(".core")).toHaveAttribute("data-phase", "review");
  return { record, proposal, responses, url, id, ticket, observation };
}

test("engineer views evidence in an explicitly simulated case", async ({
  page,
}) => {
  const { ticket, observation, id } = await openReview(page);
  await expect(page.getByText("Simulated execution")).toBeVisible();
  await expect(page.getByText(ticket.description)).toBeVisible();
  await expect(page.locator("table").getByText(/\+second/)).toBeVisible();
  await page.locator(".identityPanel summary").click();
  await expect(page.getByText("Evidence proof")).toBeVisible();
  if (process.env.CLIFF_VISUAL_TEST) {
    await page.screenshot({ path: "../../.venv/inspection.png" });
  }
  if (process.env.CLIFF_VISUAL_TEST) {
    await page.waitForTimeout(4200);
    await page.screenshot({ path: "../../.venv/review-v2.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "../../.venv/review-v2-small.png" });
    await page.setViewportSize({ width: 1280, height: 820 });
  }
  await page.getByRole("button", { name: /Inspect exact diff/i }).click();
  await expect(page.locator("table").getByText(/\+second/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Approve repair|Release to Mercury/ }),
  ).toHaveCount(0);
  await expect(
    page.locator("tbody tr").filter({ hasText: "+second" }).first(),
  ).toContainText("18");
  await expect(page.getByRole("tab", { name: "Evidence" })).toHaveCount(0);
  await page.getByRole("link", { name: /Open investigation/i }).click();
  await expect(page).toHaveURL("/investigations/" + id);
  await expect(
    page.getByRole("button", { name: /Inspect exact diff/i }),
  ).toHaveCount(0);
  await expect(
    page.locator(".candidateChecks [data-result=Passed]"),
  ).toHaveCount(2);
  await expect(page.locator(".testLedger summary")).toBeVisible();
  await page.getByRole("tab", { name: "Evidence" }).click();
  await page.getByText(observation.operation).click();
  await expect(page.getByText("fixture output")).toBeVisible();
  await page.getByRole("tab", { name: "Tests" }).click();
  await expect(
    page.getByText("Baseline checkout rejected").first(),
  ).toBeVisible();
  await expect(page.getByText("Older candidate failure")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (process.env.CLIFF_VISUAL_TEST && page.url().endsWith("/new")) {
    await page.screenshot({ path: "../../.venv/obsidian-small.png" });
  }
  await page.reload();
  await expect(page.getByRole("main").getByText(/Sign in to/)).toBeVisible();
});

test("Core remains static offscreen and under reduced motion", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1320, height: 830 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/new");
  const core = page.locator(".core");
  await expect(core).toHaveAttribute("data-visible", "");
  await expect(core).toHaveAttribute("data-phase", "idle");
  const playing = () =>
    core.evaluate((el) =>
      el
        .getAnimations({ subtree: true })
        .some((a) => a.playState === "running"),
    );
  await expect.poll(playing).toBe(true);
  const field = page.locator("main textarea").first();
  await field.fill("Delivery is unavailable");
  if (process.env.CLIFF_VISUAL_TEST) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(350);
    await page.screenshot({ path: info.outputPath("intake.png") });
  }
  await page.setViewportSize({ width: 375, height: 540 });
  await page.addStyleTag({ content: "body{padding-bottom:110vh}" });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(playing).toBe(false);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(playing).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(playing).toBe(false);
  await expect(field).toHaveValue("Delivery is unavailable");
  await expect(core).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});

test("GET-only fixtures exercise mobile review, release focus and terminal status", async ({
  page,
}, info) => {
  const { record, proposal, responses, id } = await openReview(page, true);
  const core = page.locator(".core");
  const refresh = async () => {
    await page.getByRole("button", { name: "Refresh records" }).click();
  };
  const capture = async (name: string) => {
    if (process.env.CLIFF_VISUAL_TEST) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: info.outputPath(name + ".png") });
    }
  };
  await page.setViewportSize({ width: 375, height: 720 });
  await page.getByRole("button", { name: /Inspect exact diff/i }).click();
  await expect(page.getByRole("tab", { name: "Tests" })).toHaveCount(0);
  for (const name of [
    "Reject repair",
    "Approve repair",
    "Release to Mercury",
  ]) {
    if (name.startsWith("Release")) {
      const { baseline, revision, digest, proof } =
        proposal.change as typeof proposal.change & Record<string, string>;
      record.state = proposal.stage = proposal.change.status = "approved";
      proposal.decision = {
        binding: { baseline, revision, digest, proof },
        actor: "Fixture",
        comment: "Inspection only",
        created: record.created,
        decision: "approve",
      };
      await refresh();
      await expect(core).toHaveAttribute("data-phase", "completed");
    }
    const trigger = page.getByRole("button", { name, exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const confirm = dialog.getByRole("button", { name: /confirm/i });
    await expect(confirm).toBeDisabled();
    await expect(confirm).toBeInViewport({ ratio: 1 });
    const details = dialog.locator(".exactChange");
    await expect(details.locator("summary")).toContainText("1".repeat(12));
    await details.locator("summary").click();
    await expect(details.locator("dd code")).toHaveCount(4);
    await expect(details.locator("dd code").last()).toBeVisible();
    await details.locator("summary").click();
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await capture(name.split(" ")[0]);
    await dialog.getByRole("checkbox").check();
    await expect(confirm).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
  const releaseId = "b".repeat(32);
  const path = "/releases/" + releaseId;
  const entry = {
    id: releaseId,
    run: id,
    state: "release_failed",
    actor: "Fixture",
    detail: "Fixture: verification stopped",
    created: record.created,
    previous: "0".repeat(64),
    candidate: "1".repeat(64),
  };
  responses[path] = entry;
  responses["/releases"] = [entry];
  responses[path + "/events"] = null;
  await page.setViewportSize({ width: 1280, height: 840 });
  await page
    .getByRole("link", { name: "Releases", exact: true })
    .first()
    .click();
  await page.locator("a.record[href='" + path + "']").click();
  await expect(core).toHaveAttribute("data-phase", "failed");
  await expect(page.getByText(/Fixture: verification stopped/)).toBeVisible();
  await capture("failed-release");
  entry.state = "verified";
  entry.detail = "Fixture: post-release checks recorded";
  await refresh();
  await expect(core).toHaveAttribute("data-phase", "completed");
  await expect(page.getByText(/Fixture: post-release/)).toBeVisible();
  await capture("verified-release");
});

test("sidebar opens every list and supports a direct reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.goto("/new");
  for (const area of [
    "inbox",
    "investigations",
    "reviews",
    "releases",
    "settings",
  ]) {
    await page.locator('aside a[href="/' + area + '"]').click();
    await expect(page).toHaveURL("/" + area, { timeout: 25000 });
    const title = page.getByRole("main").getByRole("heading", { level: 1 });
    await expect(title).toHaveText(new RegExp("^" + area + "$", "i"));
    await page.reload();
    await expect(title).toHaveText(new RegExp("^" + area + "$", "i"));
  }
});

test("engineer checks a scoped draft before requesting a separate run", async ({
  page,
}) => {
  await openReview(page, true);
  await page.getByRole("button", { name: /Inspect exact diff/i }).click();
  await page.getByRole("button", { name: "Open sandbox code" }).click();
  const field = page.getByRole("textbox", { name: /Edit line 2/ });
  await expect(field).toHaveValue("    proposed");
  await field.fill("    engineer_change");
  await expect(page.locator(".editComparison")).toContainText(/Unsaved draft/i);
  await expect(page.locator(".editComparison pre")).toHaveText("proposed");
  await expect(
    page.getByRole("button", { name: "Approve repair" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Candidate source" }),
  ).toContainText("engineer_change");
  await expect(
    page.getByRole("button", { name: "Approve repair" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Test revision" }).click();
  await expect(
    page.getByRole("button", { name: "Confirm new run" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Discard edits" }).click();
  await expect(field).toHaveValue("    proposed");
});
