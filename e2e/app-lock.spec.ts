import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { newEmail, signInEmailTo } from "./support/mail.ts";
import { signUp, skipAddingSomeone } from "./support/signup.ts";

// App Lock as she uses it (issue #14, ADR-0009), against local Supabase.

const LOCKED = { name: "ForHer is locked" } as const;

async function signedUpWithPin(page: Page, pin: string): Promise<void> {
  await signUp(page, { email: newEmail("lock-app"), name: "Ada" });
  await skipAddingSomeone(page);
  await page.getByRole("link", { name: "Your account" }).click();
  await page.getByLabel("New PIN", { exact: true }).fill(pin);
  await page.getByLabel("Type the new PIN again").fill(pin);
  await page.getByRole("button", { name: "Turn on App Lock" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
}

async function unlockWith(page: Page, pin: string): Promise<void> {
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "Unlock" }).click();
}

test("she turns on App Lock, and ForHer asks for her PIN each time it opens", async ({ page }) => {
  await signedUpWithPin(page, "246810");
  await expect(page.getByText("App Lock is on.")).toBeVisible();
  await expect(page.getByText("It does not encrypt what is stored on this phone.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", LOCKED)).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);

  await unlockWith(page, "111111");
  await expect(page.getByRole("alert")).toHaveText("That PIN didn't work.");
  await unlockWith(page, "246810");
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
});

test("she changes her PIN, then turns App Lock off", async ({ page }) => {
  await signedUpWithPin(page, "135791");

  await page.getByLabel("Current PIN").fill("000000");
  await page.getByLabel("New PIN", { exact: true }).fill("975319");
  await page.getByLabel("Type the new PIN again").fill("975319");
  await page.getByRole("button", { name: "Change PIN" }).click();
  await expect(page.getByRole("alert")).toHaveText("That PIN didn't work.");

  await page.getByLabel("Current PIN").fill("135791");
  await page.getByLabel("New PIN", { exact: true }).fill("975319");
  await page.getByLabel("Type the new PIN again").fill("975319");
  await page.getByRole("button", { name: "Change PIN" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

  await page.reload();
  await unlockWith(page, "135791");
  await expect(page.getByRole("alert")).toHaveText("That PIN didn't work.");
  await unlockWith(page, "975319");
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();

  await page.getByLabel("Your PIN, to turn App Lock off").fill("975319");
  await page.getByRole("button", { name: "Turn off App Lock" }).click();
  await expect(page.getByRole("status").filter({ hasText: "App Lock is off." })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
});

test("ForHer locks again after a minute in the background, not before", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00+01:00"));
  await signedUpWithPin(page, "864201");
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByRole("link", { name: "Support Circle" })).toBeVisible();

  await seams.hide();
  await seams.show();
  await expect(page.getByRole("link", { name: "Support Circle" })).toBeVisible();

  await seams.hide();
  await seams.advanceBy({ minutes: 1 });
  await seams.show();
  await expect(page.getByRole("heading", LOCKED)).toBeVisible();
  await expect(page.getByRole("link", { name: "Support Circle" })).toHaveCount(0);

  await unlockWith(page, "864201");
  await expect(page.getByRole("link", { name: "Support Circle" })).toBeVisible();
});

test("Comfort Mode and 112 never need the PIN, and show nothing of hers", async ({ page, seams }) => {
  await signedUpWithPin(page, "192837");
  await page.reload();
  await expect(page.getByRole("heading", LOCKED)).toBeVisible();

  await page.getByRole("button", { name: "Call 112" }).click();
  expect(await seams.openedLinks()).toEqual(["tel:112"]);

  await page.getByRole("link", { name: "Open Comfort Mode" }).click();
  await expect(page.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
  await expect(page.getByText("Ada", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Your account" })).toHaveCount(0);

  // Straight from the home-screen shortcut, too.
  await page.goto("/comfort");
  await expect(page.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
  await expect(page.getByRole("heading", LOCKED)).toHaveCount(0);
});

test("every screen but Comfort Mode and onboarding is locked", async ({ page }) => {
  await signedUpWithPin(page, "314159");
  for (const path of ["/", "/account", "/circle", "/circle/add", "/meals", "/comfort/setup", "/welcome"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", LOCKED), path).toBeVisible();
  }
  for (const path of ["/comfort", "/signin", "/signup"]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first(), path).toBeVisible();
    await expect(page.getByRole("heading", LOCKED), path).toHaveCount(0);
  }
});

test("offline, ForHer stays locked until it can check her PIN; Comfort Mode still works", async ({ page }) => {
  await signedUpWithPin(page, "271828");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", LOCKED)).toBeVisible();
  await expect(page.getByText("Connect to the internet to unlock ForHer.")).toBeVisible();
  await expect(page.getByLabel("PIN", { exact: true })).toHaveCount(0);

  await page.getByRole("link", { name: "Open Comfort Mode" }).click();
  await expect(page.getByRole("heading", { name: "Warmth on your belly" })).toBeVisible();
  await page.goBack();

  await page.context().setOffline(false);
  await unlockWith(page, "271828");
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
});

test("signed in on a new phone, nothing opens until she enters her PIN", async ({ browser }) => {
  const bisi = await signedUp("lock-new-phone", "Bisi");
  expect((await bisi.client.rpc("set_pin", { new_pin: "556677" })).data).toEqual({ result: "ok" });

  const phone = await (await browser.newContext()).newPage();
  await phone.goto("/signin");
  await phone.getByLabel("Email address").fill(bisi.email);
  await expect(async () => {
    await phone.getByRole("button", { name: "Email me a code" }).click();
    await expect(phone.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const { code } = await signInEmailTo(bisi.email, 1);
  await phone.getByLabel("Code").fill(code);
  await phone.getByRole("button", { name: "Sign in" }).click();

  await expect(phone.getByText("You signed in on this phone. Enter your PIN to finish.")).toBeVisible();
  await phone.goto("/circle");
  await expect(phone.getByRole("heading", LOCKED)).toBeVisible();

  await unlockWith(phone, "556677");
  await expect(phone.getByRole("heading", { name: "Support Circle" })).toBeVisible();
});

test("after five wrong PINs she is told to wait, and no PIN appears in the console", async ({ browser }) => {
  const chi = await signedUp("lock-wait", "Chi");
  expect((await chi.client.rpc("set_pin", { new_pin: "102938" })).data).toEqual({ result: "ok" });

  const context = await browser.newContext();
  const phone = await context.newPage();
  const logged: string[] = [];
  phone.on("console", (message) => logged.push(message.text()));
  phone.on("pageerror", (error) => logged.push(error.message));

  await phone.goto("/signin");
  await phone.getByLabel("Email address").fill(chi.email);
  await expect(async () => {
    await phone.getByRole("button", { name: "Email me a code" }).click();
    await expect(phone.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const { code } = await signInEmailTo(chi.email, 1);
  await phone.getByLabel("Code").fill(code);
  await phone.getByRole("button", { name: "Sign in" }).click();

  const tried = ["000001", "000002", "000003", "000004"];
  for (const pin of tried) {
    await unlockWith(phone, pin);
    await expect(phone.getByRole("alert")).toHaveText("That PIN didn't work.");
  }
  await unlockWith(phone, "000005");
  await expect(phone.getByRole("alert")).toHaveText(/^Too many tries\. Try again in \d+ seconds\.$/);
  await expect(phone.getByRole("button", { name: "Unlock" })).toBeDisabled();

  for (const pin of [...tried, "000005", "102938"]) {
    expect(logged.join("\n")).not.toContain(pin);
  }
  await context.close();
});

test("after she signs out, what is left on this phone stays locked until she signs in", async ({ page }) => {
  await signUp(page, { email: newEmail("lock-signed-out"), name: "Dayo" });
  await skipAddingSomeone(page);
  await page.getByRole("link", { name: "Food and essentials" }).click();
  await page.getByRole("group", { name: "What you use" }).getByLabel("Pads").check();
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();

  await expect(page.getByRole("heading", LOCKED)).toBeVisible();
  await expect(page.getByText("Sign in to open ForHer on this phone.")).toBeVisible();
  await page.goto("/meals");
  await expect(page.getByRole("heading", LOCKED)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Comfort Mode" })).toBeVisible();
});
