import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".mail-list button")).toHaveCount(24);
});

test("all decisions can be inspected, with drafts withheld for sensitive cases", async ({ page }) => {
  const article = page.getByRole("article");
  await expect(article).toContainText("Message m11");
  await expect(article).toContainText("Escalate to Safety");
  await article.getByText("Decision evidence").click();
  await expect(article.locator("q")).toHaveText("Burning");
  await article.getByText("Auto-reply blocked").click();
  await expect(article).toContainText("A risk signal requires human review.");
  const ids = new Set<string>();
  let drafts = 0;
  for (let index = 0; index < 24; index++) {
    await page.locator(".mail-list button").nth(index).click();
    const id = await article.locator("[aria-live]").innerText();
    ids.add(id);
    await expect(article.getByText("Auto-reply blocked")).toBeVisible();
    const draft = await article.locator(".draft").count();
    drafts += draft;
    if (["Message m11", "Message m08", "Message m03", "Message m20"].includes(id)) expect(draft).toBe(0);
    if (id === "Message m17") {
      await expect(article.locator(".ticket")).toContainText("12 Dec 2026 · 14:00–17:00 IST");
      await expect(article.locator(".draft")).toContainText("2:00 PM and 5:00 PM IST");
    }
  }
  expect(ids.size).toBe(24);
  expect(drafts).toBe(14);
  await expect(page.getByRole("button", { name: /send|approve/i })).toHaveCount(0);
});

test("filter, sort, recover from empty results and navigate linked contacts", async ({ page }) => {
  const rows = page.locator(".mail-list button");
  await page.getByRole("button", { name: "Urgent" }).click();
  await expect(rows).toHaveCount(5);
  await page.getByRole("button", { name: "Filter messages" }).click();
  await page.getByRole("combobox", { name: "Priority" }).selectOption("P0");
  await page.getByText("Done").click();
  await expect(rows).toHaveCount(1);
  await page.keyboard.press("/");
  await page.keyboard.type("no-such-subject");
  await page.getByText("Reset all filters").click();
  await page.getByRole("button", { name: "Sort messages" }).click();
  await page.getByText("Newest first").click();
  await expect(page.getByRole("article")).toContainText("Message m24");
  await page.getByLabel("Search inbox").fill("sr-40112");
  await expect(rows).toHaveCount(3);
  await page.locator(".history button").first().click();
  await expect(page.getByRole("article")).toContainText("Message m01");
  await expect(page.locator(".warning")).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("article")).toContainText("Message m07");
});

test("mobile queue, team drawer and back navigation", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Dispatch" }).click();
  await expect(page.locator(".mail-list button")).toHaveCount(5);
  await page.locator(".mail-list button").first().click();
  await expect(page.getByRole("article")).toBeVisible();
  await expect(page.locator(".history button")).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole("button", { name: "Back to messages" }).click();
  await expect(page.getByRole("heading", { name: "Dispatch" })).toBeVisible();
});
