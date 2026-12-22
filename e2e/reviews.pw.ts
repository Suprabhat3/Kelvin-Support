import { expect, test, type Page } from "@playwright/test";

async function select(page: Page, id: string) {
  await page.getByLabel("Search inbox").fill(id);
  await expect(page.getByRole("article")).toContainText("Message " + id);
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const confirm = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
async function reset(page: Page) {
  await button(page, "Reset my demo").click();
  await confirm(page, "Reset my demo");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("a visitor cannot invoke scheduled cleanup", async ({ request }) => {
  const response = await request.get("/api/cron/cleanup");
  expect(response.status()).toBe(401);
  expect(response.headers()["cache-control"]).toContain("no-store");
});

test("two visitors review the same draft independently, reload and reset", async ({ page, browser, baseURL }) => {
  const other = await browser.newPage({ baseURL });
  try {
    for (const p of [page, other]) {
      await p.goto("/");
      await select(p, "m17");
    }
    await button(page, "Approve draft").click();
    await confirm(page, "Approve draft");
    await expect(page.locator(".review-status")).toHaveText("Approved");
    await button(other, "Reject").click();
    await expect(other.getByRole("dialog").getByRole("button", { name: "Reject draft" })).toBeDisabled();
    await other.getByLabel("Correction reason").selectOption("context");
    await confirm(other, "Reject draft");
    await expect(other.locator(".review-status")).toHaveText("Rejected");
    for (const p of [page, other]) {
      await p.reload();
      await select(p, "m17");
      await p.getByText("Audit history (1)").click();
      await expect(p.locator(".audit li")).toContainText("kelvin-v1");
    }
    await expect(page.locator(".audit li")).toContainText("Approved");
    await expect(other.locator(".audit li")).toContainText("Missing context");
    await reset(page);
    await select(page, "m17");
    await expect(page.locator(".review-status")).toHaveText("Pending");
    await other.reload();
    await select(other, "m17");
    await expect(other.locator(".review-status")).toHaveText("Rejected");
    await reset(other);
  } finally {
    await other.close();
  }
});

test("records protected tasks and corrections without enabling a reply", async ({ page }) => {
  await page.goto("/");
  await expect(button(page, "Approve draft")).toHaveCount(0);
  await expect(button(page, "Reroute")).toHaveCount(0);
  await button(page, "Record handoff").click();
  await confirm(page, "Record handoff");
  await button(page, "Mark reviewed").click();
  await confirm(page, "Mark reviewed");
  await expect(page.locator(".review-status")).toHaveText("Reviewed");
  await button(page, "Flag correction").click();
  await page.getByLabel("Correction reason").selectOption("context");
  await confirm(page, "Flag correction");
  await page.getByText("Audit history (3)").click();
  await expect(page.locator(".audit li")).toHaveCount(3);
  await expect(page.locator(".review-task")).toContainText("Safety · Reviewed");
  await expect(page.locator(".draft")).toHaveCount(0);
  await reset(page);
});

test("edits keep the original and a later reroute supersedes approval", async ({ page }) => {
  await page.goto("/");
  await select(page, "m17");
  const original = await page.locator(".draft p").innerText();
  await button(page, "Edit").click();
  await page.getByLabel("Greeting").selectOption("Hello,");
  await page.getByLabel("Correction reason").selectOption("tone");
  await confirm(page, "Approve edit");
  await expect(page.locator(".review-status")).toHaveText("Edited & approved");
  await page.reload();
  await select(page, "m17");
  await expect(page.locator(".draft p").first()).toHaveText("Hello, " + original);
  await page.getByText("Original draft").click();
  await expect(page.locator(".draft details p")).toHaveText(original);
  await button(page, "Reroute").click();
  await page.getByLabel("New team").selectOption("DISPATCH");
  await page.getByLabel("Correction reason").selectOption("team");
  await confirm(page, "Reroute");
  await expect(page.locator(".review-status")).toHaveText("Rerouted");
  await page.getByText("Audit history (2)").click();
  await expect(page.locator(".audit li").first()).toContainText("Support → Dispatch");
  await button(page, "Filter messages").click();
  await page.getByLabel("Review state").selectOption("rerouted");
  await button(page, "Done").click();
  await expect(page.locator(".mail-list button")).toHaveCount(1);
  await reset(page);
});

test("failed saves do not display success, retry works and stale tabs cannot overwrite", async ({ page, context }) => {
  await page.goto("/");
  await select(page, "m17");
  await button(page, "Approve draft").click();
  await page.route("**/api/review", async route => {
    if (route.request().postDataJSON().action === "save") return route.abort();
    await route.continue();
  });
  await confirm(page, "Approve draft");
  await expect(page.getByRole("alert")).toContainText("unconfirmed");
  await expect(page.locator(".review-status")).toHaveText("Pending");
  await page.unroute("**/api/review");
  const stale = await context.newPage();
  await stale.goto("/");
  await select(stale, "m17");
  await confirm(page, "Approve draft");
  await expect(page.locator(".review-status")).toHaveText("Approved");
  await button(stale, "Reject").click();
  await stale.getByLabel("Correction reason").selectOption("tone");
  await confirm(stale, "Reject draft");
  await expect(stale.getByRole("alert")).toContainText("Reload");
  await stale.close();
  await reset(page);
});

test("rejects cross-origin writes, extra workspace IDs and oversized requests", async ({ request, baseURL }) => {
  for (const [origin, data, code] of [
    ["https://example.com", { action: "start" }, 403],
    [baseURL!, { action: "start", workspaceId: "other" }, 400],
    [baseURL!, { action: "start", text: "a".repeat(4097) }, 413],
  ] as const) {
    const response = await request.post("/api/review", { headers: { Origin: origin }, data });
    expect(response.status()).toBe(code);
  }
});

test("mobile returns to filters after reviewing the last matching draft", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  await button(page, "Filter messages").click();
  await page.getByLabel("Review state").selectOption("pending");
  await button(page, "Done").click();
  await page.getByLabel("Search inbox").fill("m17");
  await page.locator(".mail-list button").click();
  await button(page, "Edit").click();
  await page.getByLabel("Greeting").selectOption("Hello,");
  await page.getByLabel("Correction reason").selectOption("tone");
  await confirm(page, "Approve edit");
  await expect(button(page, "Reset all filters")).toBeVisible();
  await button(page, "Reset all filters").click();
  await button(page, "Open navigation").click();
  await button(page, "Reset my demo").click();
  await confirm(page, "Reset my demo");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
