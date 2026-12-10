import type { Page } from "@playwright/test";
import { findIndiscreetWords } from "../src/privacy/discreet.ts";
import { expect, test } from "./fixtures.ts";
import { newClient, signedInWithoutProfile, signedUp } from "./support/accounts.ts";
import { newEmail, signInEmailTo } from "./support/mail.ts";

// Signing up and in with a one-time email code (issue #3), against local
// Supabase and its mail catcher.

const SUPABASE = "127.0.0.1:54321";

async function enterAgeConsentAndName(page: Page, details: { dateOfBirth: string; name: string }) {
  await page.getByLabel("Date of birth").fill(details.dateOfBirth);
  await page.getByRole("button", { name: "Continue" }).click();

  const agree = page.getByRole("button", { name: "Agree and continue" });
  await expect(agree).toBeDisabled();
  await page.getByLabel("I have read this and I agree").check();
  await agree.click();

  await page.getByLabel("Your name").fill(details.name);
  await page.getByRole("button", { name: "Continue" }).click();
}

async function enterEmailAndCode(page: Page, email: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const sent = await signInEmailTo(email);
  await page.getByLabel("Code").fill(sent.code);
  await page.getByRole("button", { name: "Sign in" }).click();
  return sent;
}

async function signUp(page: Page, details: { email: string; name: string }) {
  await page.goto("/");
  await page.getByRole("link", { name: "Create your account" }).click();
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: details.name });
  return enterEmailAndCode(page, details.email);
}

test("she signs up with an email code and lands on the home screen", async ({ page }) => {
  const email = newEmail("signup");

  const sent = await signUp(page, { email, name: "Ada" });

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Your account" })).toBeVisible();
  expect(sent.subject).toBe("Your sign-in code");
  expect(findIndiscreetWords(`${sent.subject}\n${sent.text}`)).toEqual([]);
});

test("she can change her display name later", async ({ page }) => {
  await signUp(page, { email: newEmail("rename"), name: "Ada" });
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Ada");

  await page.getByLabel("Your name").fill("  Ada\nO.  ");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Saved. New messages will use this name.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Your name")).toHaveValue("Ada O.");
});

test("she signs in again on a new phone with a fresh code", async ({ page, browser }) => {
  const email = newEmail("return");
  await signUp(page, { email, name: "Bisi" });
  await expect(page.getByRole("link", { name: "Your account" })).toBeVisible();

  const newPhone = await browser.newPage();
  await newPhone.goto("/");
  await newPhone.getByRole("link", { name: "I already have an account" }).click();
  await newPhone.getByLabel("Email address").fill(email);
  await newPhone.getByRole("button", { name: "Email me a code" }).click();
  await expect(newPhone.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const second = await signInEmailTo(email, 1);
  await newPhone.getByLabel("Code").fill(second.code);
  await newPhone.getByRole("button", { name: "Sign in" }).click();

  // Her Profile already exists, so she isn't asked her age or name again.
  await expect(newPhone).toHaveURL("/");
  await newPhone.getByRole("link", { name: "Your account" }).click();
  await expect(newPhone.getByLabel("Your name")).toHaveValue("Bisi");
  await newPhone.close();
});

test("signing in never creates an account: a new email is sent to sign-up", async ({ page }) => {
  const email = newEmail("nosuchaccount");
  await page.goto("/signin");

  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "There's no ForHer account for that email. Check it, or go back and create an account.",
  );
  // Still no account: asking again without creating one is refused too.
  const again = await newClient().auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  expect(again.error?.code).toBe("otp_disabled");
});

test("signing in to an account whose sign-up never finished asks the remaining steps", async ({ page }) => {
  const unfinished = await signedInWithoutProfile("unfinished");
  await page.goto("/signin");

  await page.getByLabel("Email address").fill(unfinished.email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByLabel("Code").fill((await signInEmailTo(unfinished.email, 1)).code);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("heading", { name: "When were you born?" })).toBeVisible();
  await enterAgeConsentAndName(page, { dateOfBirth: "1990-01-15", name: "Chi" });

  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Chi");
});

test("a wrong code is refused kindly and a new one can be sent", async ({ page }) => {
  const { email } = await signedUp("wrongcode", "Ngozi");
  await page.goto("/signin");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  const first = await signInEmailTo(email, 1);

  const wrong = first.code === "000000" ? "111111" : "000000";
  await page.getByLabel("Code").fill(wrong);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("That code didn't work. Check it, or send a new one.");

  await page.waitForTimeout(1_100); // local Supabase allows one email a second per address
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByText("We sent a new code.")).toBeVisible();
  await signInEmailTo(email, 2);
});

test("someone under 18 is turned away kindly, and nothing is sent anywhere", async ({ page, seams }) => {
  const serverRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(SUPABASE)) serverRequests.push(request.url());
  });
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await page.goto("/signup");

  await page.getByLabel("Date of birth").fill("2008-12-11"); // 18 tomorrow
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "ForHer is for adults" })).toBeVisible();
  await expect(page.getByText("We haven't saved anything you typed.")).toBeVisible();
  await expect(page.getByLabel("Email address")).toHaveCount(0);
  expect(serverRequests).toEqual([]);
});

test("she is let in on her 18th birthday", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await page.goto("/signup");

  await page.getByLabel("Date of birth").fill("2008-12-10");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Your data, your choice" })).toBeVisible();
});

test("the consent wording is honest about where her data lives and its encryption", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Date of birth").fill("1995-06-01");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByText("Supabase in London, UK")).toBeVisible();
  await expect(page.getByText("it is not end-to-end encrypted")).toBeVisible();
  await expect(page.getByLabel("I have read this and I agree")).not.toBeChecked();
});
