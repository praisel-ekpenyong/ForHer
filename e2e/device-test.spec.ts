import { expect, test } from "./fixtures.ts";
import { linkShapes, ON_IT_LINK, supportRequestMessage, WEB_SHARE_ROW_ID } from "../src/device-test/links.ts";

test("the hidden device test shows the device string and the message it sends", async ({ page }) => {
  await page.goto("/device-test");

  await expect(page.getByRole("heading", { name: "Device test" })).toBeVisible();
  const device = (await page.getByTestId("device-string").textContent())?.trim() ?? "";
  expect(device.length).toBeGreaterThan(0);
  const message = page.getByTestId("message");
  await expect(message).toContainText(`On it: ${ON_IT_LINK}`);
  await expect(message).toContainText(supportRequestMessage().split("\n")[0] ?? "");
});

test("the device test is hidden: nothing in the app links to it", async ({ page }) => {
  for (const path of ["/", "/comfort", "/comfort/setup"]) {
    await page.goto(path);
    await expect(page.locator('a[href="/device-test"]')).toHaveCount(0);
  }
});

test("each tap opens the composer's link shape through Dispatch, in order", async ({ page, seams }) => {
  await page.goto("/device-test");

  for (const shape of linkShapes()) {
    await page.getByRole("button", { name: shape.label }).click();
  }

  expect(await seams.openedLinks()).toEqual(linkShapes().map((shape) => shape.link));
});

test("Web Share is offered and its absence recorded, not hidden", async ({ page }) => {
  await page.goto("/device-test");

  await page.getByRole("button", { name: "Share a small PDF on WhatsApp (Web Share)" }).click();

  // Desktop Chromium has no Web Share, so the row records why instead of failing silently.
  await expect(page.getByTestId(`row-${WEB_SHARE_ROW_ID}`)).toContainText("Web Share of files not supported");
});

test("Copy report yields a text table headed by the device string", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/device-test");

  const device = (await page.getByTestId("device-string").textContent())?.trim() ?? "";
  await page.getByRole("button", { name: "Phone call" }).click();
  await page.getByLabel("Note for Phone call").fill("opened dialler");
  await page.getByRole("button", { name: "Copy report" }).click();

  const report = await page.evaluate(() => navigator.clipboard.readText());
  expect(report).toContain(`Device: ${device}`);
  expect(report).toContain("Row | Tapped at | Note");
  expect(report).toMatch(/^Phone call \| 20\d\d-.*\| opened dialler$/m);
  expect(report).toContain("Share a small PDF on WhatsApp (Web Share) | not tapped");
});
