import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp, type TestAccount } from "./support/accounts.ts";
import { signInEmailTo } from "./support/mail.ts";
import { phoneSignedInAs } from "./support/signup.ts";

// App Lock in the app she uses (issue #14): set a PIN, re-lock after time in
// the background (the controllable clock), reach Comfort Mode with no PIN,
// and unlock again. Server-side enforcement is in app-lock-security.spec.ts.

/** Backgrounds the tab, advances the test clock, then foregrounds it again. */
async function backgroundFor(page: Page, minutes: number): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.evaluate((mins) => {
    window.__FORHER_E2E__?.clock?.advanceBy({ minutes: mins });
  }, minutes);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

async function setPin(page: Page, pin: string): Promise<void> {
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByRole("heading", { name: "App Lock" })).toBeVisible();
  await page.getByLabel("New PIN", { exact: true }).fill(pin);
  await page.getByLabel("Confirm new PIN").fill(pin);
  await page.getByRole("button", { name: "Set PIN" }).click();
  await expect(page.getByText("App Lock is on.")).toBeVisible();
}

/** Signs in through the app on a fresh phone, without going via home first. */
async function signInOnNewPhone(browser: Browser, account: TestAccount, emailsSoFar: number): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/signin");
  await page.getByLabel("Email address").fill(account.email);
  await expect(async () => {
    await page.getByRole("button", { name: "Email me a code" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const { code } = await signInEmailTo(account.email, emailsSoFar);
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  return page;
}

test("a PIN re-locks after time in the background, and Comfort Mode still opens with no PIN and no history", async ({ browser }) => {
  const account = await signedUp("applock-ui", "Ada");
  const phone = await phoneSignedInAs(browser, account, 1);

  await setPin(phone, "1234");

  // Reopening the app locks again; the PIN opens it.
  await phone.goto("/");
  await expect(phone.getByRole("heading", { name: "Unlock ForHer" })).toBeVisible();
  await phone.getByLabel("PIN").fill("1234");
  await phone.getByRole("button", { name: "Unlock" }).click();
  await expect(phone.getByRole("link", { name: "Your account" })).toBeVisible();

  await backgroundFor(phone, 3);

  await expect(phone.getByRole("heading", { name: "Unlock ForHer" })).toBeVisible();
  await expect(phone.getByRole("link", { name: "Your account" })).toHaveCount(0);

  // Comfort Mode bypasses the PIN and shows none of her history.
  await phone.goto("/comfort");
  await expect(phone.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
  await expect(phone.locator("form, input")).toHaveCount(0);
  await expect(phone.getByText("Ada")).toHaveCount(0);

  // A short background gap would not have locked her (covered by unit tests
  // on the controllable clock); the wrong PIN counts down, the right opens.
  await phone.goto("/");
  await expect(phone.getByRole("heading", { name: "Unlock ForHer" })).toBeVisible();
  await phone.getByLabel("PIN").fill("9999");
  await phone.getByRole("button", { name: "Unlock" }).click();
  await expect(phone.getByText(/That PIN is not right\. 4 tries left\./)).toBeVisible();

  await phone.getByLabel("PIN").fill("1234");
  await phone.getByRole("button", { name: "Unlock" }).click();
  await expect(phone.getByRole("link", { name: "Your account" })).toBeVisible();
});

test("signing in on a new phone stays locked until the PIN is entered", async ({ browser }) => {
  const account = await signedUp("applock-newdevice", "Bisi");
  const firstPhone = await phoneSignedInAs(browser, account, 1);
  await setPin(firstPhone, "2468");

  const newPhone = await signInOnNewPhone(browser, account, 2);
  await expect(newPhone.getByRole("heading", { name: "Unlock ForHer" })).toBeVisible();

  await newPhone.goto("/comfort");
  await expect(newPhone.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();

  await newPhone.goto("/");
  await newPhone.getByLabel("PIN").fill("2468");
  await newPhone.getByRole("button", { name: "Unlock" }).click();
  await expect(newPhone.getByRole("link", { name: "Your account" })).toBeVisible();
});
