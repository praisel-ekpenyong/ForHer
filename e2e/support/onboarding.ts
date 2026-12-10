import type { Page } from "@playwright/test";
import { expect } from "../fixtures.ts";

/** The sign-up steps before her email: date of birth, consent, then display name. */
export async function enterAgeConsentAndName(page: Page, details: { dateOfBirth: string; name: string }) {
  await page.getByLabel("Date of birth").fill(details.dateOfBirth);
  await page.getByRole("button", { name: "Continue" }).click();

  const agree = page.getByRole("button", { name: "Agree and continue" });
  await expect(agree).toBeDisabled();
  await page.getByLabel("I have read this and I agree").check();
  await agree.click();

  await page.getByLabel("Your name").fill(details.name);
  await page.getByRole("button", { name: "Continue" }).click();
}
