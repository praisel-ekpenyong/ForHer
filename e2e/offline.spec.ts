import { chromium, devices, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

test("she is told once ForHer is ready to use without internet", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("status")).toHaveText("Ready to use without internet.");
});

// Closing and reopening the installed app, not a reload: the browser quits,
// then starts again on the same profile with no network. The profile lives in
// this test's output folder, which Playwright clears at the start of each run.
async function reopenOffline(
  baseURL: string | undefined,
  testInfo: TestInfo,
  path: string,
  check: (reopened: Page) => Promise<void>,
): Promise<void> {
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
    await reopened.goto(path);
    await check(reopened);
  } finally {
    await browser?.close();
  }
}

test("after she sees it is ready, ForHer reopens with no connection", async ({ baseURL }, testInfo) => {
  await reopenOffline(baseURL, testInfo, "/", async (reopened) => {
    await expect(reopened.getByRole("heading", { name: "ForHer" })).toBeVisible();
    await expect(reopened.getByRole("button", { name: "Call 112" })).toBeVisible();
  });
});

test("once ForHer is ready, Comfort Mode opens with no connection", async ({ baseURL }, testInfo) => {
  await reopenOffline(baseURL, testInfo, "/comfort", async (reopened) => {
    await expect(reopened.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
    await expect(reopened.getByRole("heading", { name: "Warmth on your belly" })).toBeVisible();
    // The drawn illustrations are bundled and precached, so they show offline too.
    const illustrations = reopened.locator('article [aria-hidden="true"]');
    await expect(illustrations).toHaveCount(5);
    for (const illustration of await illustrations.all()) {
      await expect(illustration).toBeVisible();
    }
    await expect(reopened.getByRole("button", { name: "This helps me" }).first()).toBeVisible();
    await expect(reopened.getByRole("button", { name: "Call Placeholder Hospital Garki" })).toBeVisible();
  });
});

test("once ForHer is ready, the hidden device test opens with no connection", async ({ baseURL }, testInfo) => {
  await reopenOffline(baseURL, testInfo, "/device-test", async (reopened) => {
    await expect(reopened.getByRole("heading", { name: "Device test" })).toBeVisible();
    await expect(reopened.getByRole("button", { name: "Phone call" })).toBeVisible();
  });
});
