import { chromium, devices, type BrowserContext } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

test("she is told once ForHer is ready to use without internet", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("status")).toHaveText("Ready to use without internet.");
});

// Closing and reopening the installed app, not a reload: the browser quits,
// then starts again on the same profile with no network. The profile lives in
// this test's output folder, which Playwright clears at the start of each run.
test("after she sees it is ready, ForHer reopens with no connection", async ({ baseURL }, testInfo) => {
  const profile = testInfo.outputPath("browser-profile");
  const phone = { ...devices["Pixel 7"], baseURL: baseURL ?? "", serviceWorkers: "allow" as const };
  let browser: BrowserContext | undefined;

  try {
    browser = await chromium.launchPersistentContext(profile, phone);
    const first = browser.pages()[0] ?? (await browser.newPage());
    await first.goto("/");
    await expect(first.getByRole("status")).toHaveText("Ready to use without internet.");
    await browser.close();

    browser = await chromium.launchPersistentContext(profile, { ...phone, offline: true });
    const reopened = browser.pages()[0] ?? (await browser.newPage());
    await reopened.goto("/");

    await expect(reopened.getByRole("heading", { name: "ForHer" })).toBeVisible();
    await expect(reopened.getByRole("button", { name: "Call 112" })).toBeVisible();
  } finally {
    await browser?.close();
  }
});

test("once ForHer is ready, Comfort Mode opens with no connection", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Ready to use without internet.");

  await context.setOffline(true);
  await page.goto("/comfort");

  await expect(page.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Warmth on your belly" })).toBeVisible();
  await expect(page.getByRole("button", { name: "This helps me" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Call Placeholder Hospital Garki" })).toBeVisible();
});
