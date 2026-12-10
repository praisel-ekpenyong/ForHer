import { expect, test } from "./fixtures.ts";
import { newClient, signedInWithoutProfile, signedUp, type TestAccount } from "./support/accounts.ts";
import { googleIsCancelled, googleSignsIn } from "./support/google.ts";
import { enterAgeConsentAndName } from "./support/onboarding.ts";

// Signing up and in with Google (issue #4). The local stack has no Google, so
// e2e/support/google.ts answers for it; everything after Google is real.

/** What Google shares about her: never used as her display name. */
async function sharedByGoogle(account: TestAccount): Promise<TestAccount> {
  const { error } = await account.client.auth.updateUser({ data: { full_name: "Adaeze Okafor", avatar_url: "https://example.com/me.jpg" } });
  if (error) throw error;
  return account;
}

test("she signs up with Google after her age, consent and name, and lands home", async ({ page, baseURL }) => {
  const account = await sharedByGoogle(await signedInWithoutProfile("google-signup"));
  await page.goto("/signup");
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: "Ada" });

  const google = await googleSignsIn(page, account);
  await page.getByRole("button", { name: "Continue with Google" }).click();

  await expect(page).toHaveURL("/");
  expect(google).toEqual({ provider: "google", redirectTo: `${baseURL ?? ""}/auth/google` });
  await page.getByRole("link", { name: "Your account" }).click();
  // The name she typed, not the one Google shared.
  await expect(page.getByLabel("Your name")).toHaveValue("Ada");
});

test("she signs in with Google to the account she made with an email code", async ({ page }) => {
  const account = await signedUp("google-signin", "Bisi");
  await page.goto("/signin");

  await googleSignsIn(page, account);
  await page.getByRole("button", { name: "Continue with Google" }).click();

  // Her Profile already exists, so she isn't asked her age or name again.
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Bisi");
});

test("signing up with Google to an account that already exists keeps her details and tells her", async ({ page }) => {
  const account = await signedUp("google-signupagain", "Kemi");
  await page.goto("/signup");
  await enterAgeConsentAndName(page, { dateOfBirth: "1999-09-09", name: "Not Kemi" });

  await googleSignsIn(page, account);
  await page.getByRole("button", { name: "Continue with Google" }).click();

  await expect(page.getByRole("heading", { name: "You already have a ForHer account" })).toBeVisible();
  await page.getByRole("link", { name: "Go to home" }).click();
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Kemi");
});

test("someone new who signs in with Google is asked her age, consent and name first", async ({ page }) => {
  const account = await sharedByGoogle(await signedInWithoutProfile("google-new"));
  await page.goto("/signin");

  await googleSignsIn(page, account);
  await page.getByRole("button", { name: "Continue with Google" }).click();

  await expect(page.getByRole("heading", { name: "When were you born?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Your account" })).toHaveCount(0);
  await enterAgeConsentAndName(page, { dateOfBirth: "1990-01-15", name: "Chi" });

  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Chi");
});

test("someone under 18 who signs in with Google has the new account deleted", async ({ page }) => {
  const account = await sharedByGoogle(await signedInWithoutProfile("google-under18"));
  const { data } = await account.client.auth.getSession();
  const accessToken = data.session?.access_token ?? "";
  await page.goto("/signin");

  await googleSignsIn(page, account);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByLabel("Date of birth").fill("2015-01-01");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "ForHer is for adults" })).toBeVisible();
  await expect(page.getByText("We've deleted the account, signed you out on this phone")).toBeVisible();
  // Nothing Google shared about her stays on the server.
  const after = await newClient().auth.getUser(accessToken);
  expect(after.data.user).toBeNull();
  expect(after.error).not.toBeNull();
});

test("if she stops at Google, nothing is saved and she can start sign-up again", async ({ page }) => {
  await page.goto("/signup");
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: "Ada" });

  await googleIsCancelled(page);
  await page.getByRole("button", { name: "Continue with Google" }).click();

  await expect(page.getByRole("alert")).toHaveText("Google sign-in didn't finish. Nothing was saved.");
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "When were you born?" })).toBeVisible();
});
