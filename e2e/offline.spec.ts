import { chromium, devices } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "./fixtures.ts";

test("she is told once ForHer is ready to use without internet", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("status")).toHaveText("Ready to use without internet.");
});

// Closing and reopening the installed app, not a reload: the browser quits,
// then starts again on the same profile with no network.
test("after she sees it is ready, ForHer reopens with no connection", async ({ baseURL }) => {
  const profile = mkdtempSync(join(tmpdir(), "forher-offline-"));
  const phone = { ...devices["Pixel 7"], baseURL: baseURL ?? "", serviceWorkers: "allow" as const };

  const online = await chromium.launchPersistentContext(profile, phone);
  const first = online.pages()[0] ?? (await online.newPage());
  await first.goto("/");
  await expect(first.getByRole("status")).toHaveText("Ready to use without internet.");
  await online.close();

  const offline = await chromium.launchPersistentContext(profile, { ...phone, offline: true });
  const reopened = offline.pages()[0] ?? (await offline.newPage());
  await reopened.goto("/");

  await expect(reopened.getByRole("heading", { name: "ForHer" })).toBeVisible();
  await expect(reopened.getByRole("button", { name: "Call 112" })).toBeVisible();
  await offline.close();
});
