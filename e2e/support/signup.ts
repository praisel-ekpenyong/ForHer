import { expect, type Browser, type Page } from "@playwright/test";
import type { TestAccount } from "./accounts.ts";
import { signInEmailTo } from "./mail.ts";

// Signing up through the app, as she does (issue #3), for tests that need a
// new account made the real way.

export async function enterAgeConsentAndName(
  page: Page,
  details: {
    dateOfBirth: string;
    name: string;
    lastPeriodStart?: string;
    typicalCycleLength?: string;
    periodNotSure?: boolean;
  },
) {
  await page.getByLabel("Date of birth").fill(details.dateOfBirth);
  await page.getByRole("button", { name: "Continue" }).click();

  const agree = page.getByRole("button", { name: "Agree and continue" });
  await expect(agree).toBeDisabled();
  await page.getByLabel("I have read this and I agree").check();
  await agree.click();

  await page.getByLabel("Your name").fill(details.name);
  await page.getByRole("button", { name: "Continue" }).click();
  await enterLastPeriod(page, details);
}

/**
 * The last-period step of onboarding (issue #5), reached after her name in
 * both sign-up and unfinished sign-in. By default she remembers a period
 * that started twenty days ago and a 28-day cycle; `periodNotSure` says
 * "not sure" about both instead.
 */
export async function enterLastPeriod(
  page: Page,
  details: { lastPeriodStart?: string; typicalCycleLength?: string; periodNotSure?: boolean } = {},
) {
  await expect(page.getByRole("heading", { name: "Your last period" })).toBeVisible();
  if (details.periodNotSure) {
    await page.getByLabel("I'm not sure when it started").check();
    await page.getByLabel("I'm not sure how long my cycle usually is").check();
  } else {
    const lastPeriodStart =
      details.lastPeriodStart ??
      (await page.evaluate(() =>
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "Africa/Lagos",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(Date.now() - 20 * 86_400_000)),
      ));
    await page.getByLabel("When did your last period start?").fill(lastPeriodStart);
    await page.getByLabel("How long is your cycle usually, in days?").fill(details.typicalCycleLength ?? "28");
  }
  await page.getByRole("button", { name: "Continue" }).click();
}

export async function enterEmailAndCode(page: Page, email: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const sent = await signInEmailTo(email);
  await page.getByLabel("Code").fill(sent.code);
  await page.getByRole("button", { name: "Sign in" }).click();
  return sent;
}

export async function signUp(page: Page, details: { email: string; name: string }) {
  await page.goto("/");
  await page.getByRole("link", { name: "Create your account" }).click();
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: details.name });
  return enterEmailAndCode(page, details.email);
}

/** Sign-up ends by offering to add one person to her Support Circle (#10): she skips it. */
export async function skipAddingSomeone(page: Page) {
  await expect(page.getByRole("heading", { name: "Add one person you'd call on a bad day" })).toBeVisible();
  await page.getByRole("link", { name: "Skip for now" }).click();
}

/**
 * Her account, signed in on a new phone through the app. `emailsSoFar` is
 * how many sign-in emails the account was sent before this one.
 */
export async function phoneSignedInAs(browser: Browser, account: TestAccount, emailsSoFar: number): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/signin");
  await page.getByLabel("Email address").fill(account.email);
  // Supabase refuses a second code within a second of the last (supabase/config.jsonc,
  // `max_frequency`), as when sign-up just sent one: try again, as she would.
  await expect(async () => {
    await page.getByRole("button", { name: "Email me a code" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const { code } = await signInEmailTo(account.email, emailsSoFar);
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: "Your account" })).toBeVisible();
  return page;
}
