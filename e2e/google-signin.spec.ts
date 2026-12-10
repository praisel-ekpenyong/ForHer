import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { newClient, signedInWithoutProfile, signedUp, type TestAccount } from "./support/accounts.ts";
import { googleIsCancelled, googleIsLeft, googleSignsIn } from "./support/google.ts";
import { enterAgeConsentAndName, skipAddingSomeone } from "./support/signup.ts";

// Signing up and in with Google (issue #4). The local stack has no Google, so
// e2e/support/google.ts answers for it; everything after Google is real.

/** What Google shares about her: never used as her display name. */
async function sharedByGoogle(account: TestAccount): Promise<TestAccount> {
  const { error } = await account.client.auth.updateUser({ data: { full_name: "Adaeze Okafor", avatar_url: "https://example.com/me.jpg" } });
  if (error) throw error;
  return account;
}

const continueWithGoogle = (page: Page) => page.getByRole("button", { name: "Continue with Google" }).click();

/** Whether the server still has an account for this email: asking for a sign-in code never creates one. */
async function accountExists(email: string): Promise<boolean> {
  let code: string | undefined;
  // A code asked for within a second of the last is refused for that alone.
  await expect(async () => {
    code = (await newClient().auth.signInWithOtp({ email, options: { shouldCreateUser: false } })).error?.code;
    expect(code).not.toBe("over_email_send_rate_limit");
  }).toPass();
  if (code !== undefined && code !== "otp_disabled") throw new Error(`Unexpected answer: ${code}`);
  return code === undefined;
}

async function turnedAwayAsUnder18(page: Page) {
  await page.getByLabel("Date of birth").fill("2015-01-01");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "ForHer is for adults" })).toBeVisible();
}

test("she signs up with Google after her age, consent and name, and lands home", async ({ page, baseURL }) => {
  const account = await sharedByGoogle(await signedInWithoutProfile("google-signup"));
  await page.goto("/signup");
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: "Ada" });

  const google = await googleSignsIn(page, account);
  await page.getByRole("button", { name: "Continue with Google" }).click();

  await skipAddingSomeone(page);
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
  await enterAgeConsentAndName(page, { dateOfBirth: "1990-01-15", name: "Chi" });

  await skipAddingSomeone(page);
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Chi");
});

test("someone under 18 who signs in with Google has the new account deleted", async ({ page }) => {
  const account = await signedInWithoutProfile("google-under18");
  await page.goto("/signin");

  await googleSignsIn(page, account);
  await continueWithGoogle(page);
  await turnedAwayAsUnder18(page);

  await expect(page.getByText("We've deleted the account, signed you out on this phone")).toBeVisible();
  expect(await accountExists(account.email)).toBe(false);
});

test("if the account can't be deleted, someone under 18 is told so", async ({ page }) => {
  const account = await signedInWithoutProfile("google-under18kept");
  await page.route("**/rest/v1/rpc/delete_unfinished_account", (route) => route.abort());
  await page.goto("/signin");

  await googleSignsIn(page, account);
  await continueWithGoogle(page);
  await turnedAwayAsUnder18(page);

  await expect(page.getByText("To have the account removed too, ask ForHer support.")).toBeVisible();
  expect(await accountExists(account.email)).toBe(true);
});

test("leaving before finishing, she is asked to finish, and nothing of hers syncs until then", async ({ page }) => {
  const account = await sharedByGoogle(await signedInWithoutProfile("google-left"));
  const synced = async () => (await account.client.from("preferences").select("key")).data?.length;
  expect((await account.client.auth.getUser()).data.user?.user_metadata).not.toHaveProperty("full_name");
  await page.goto("/signin");
  await googleSignsIn(page, account);
  await continueWithGoogle(page);
  await expect(page.getByRole("heading", { name: "When were you born?" })).toBeVisible();

  await page.goto("/meals");
  await page.getByRole("group", { name: "What you use" }).getByLabel("Pads").check();
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByRole("link", { name: "Finish creating your account" })).toBeVisible();
  expect(await synced()).toBe(0);

  await page.getByRole("link", { name: "Finish creating your account" }).click();
  await enterAgeConsentAndName(page, { dateOfBirth: "1990-01-15", name: "Chi" });

  await skipAddingSomeone(page);
  await expect(page.getByRole("link", { name: "Your account" })).toBeVisible();
  await expect.poll(synced).toBe(1);
});

test("if the connection drops on the way back, trying again finishes her sign-up", async ({ page }) => {
  const account = await signedInWithoutProfile("google-dropreturn");
  await page.goto("/signup");
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: "Ada" });
  await googleSignsIn(page, account);
  await page.route("**/auth/v1/user", (route) => route.abort(), { times: 1 });
  await continueWithGoogle(page);

  await expect(page.getByRole("alert")).toHaveText("You're not connected to the internet. Connect and try again.");
  await page.getByRole("button", { name: "Try again" }).click();

  await skipAddingSomeone(page);
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Ada");
});

test("if saving fails after Google, trying again saves the answers she gave", async ({ page }) => {
  const account = await signedInWithoutProfile("google-dropsave");
  await page.goto("/signup");
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: "Ada" });
  await googleSignsIn(page, account);
  await page.route("**/rest/v1/rpc/complete_signup", (route) => route.abort(), { times: 1 });
  await continueWithGoogle(page);

  await expect(page.getByRole("alert")).toHaveText("You're not connected to the internet. Connect and try again.");
  await page.getByRole("button", { name: "Try again" }).click();

  await skipAddingSomeone(page);
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Your account" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Ada");
});

test("without a connection, she stays in ForHer and is told", async ({ page }) => {
  await page.goto("/signin");
  await page.route("**/auth/v1/health", (route) => route.abort());

  await continueWithGoogle(page);

  await expect(page.getByRole("alert")).toHaveText("You're not connected to the internet. Connect and try again.");
  await expect(page).toHaveURL("/signin");
});

test("stopping at Google while already signed in saves nothing to that account", async ({ page }) => {
  const account = await signedInWithoutProfile("google-cancelsignedin");
  await page.goto("/signin");
  await googleSignsIn(page, account);
  await continueWithGoogle(page);
  await expect(page.getByRole("heading", { name: "When were you born?" })).toBeVisible();

  await page.goto("/signup");
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: "Someone else" });
  await googleIsCancelled(page);
  await continueWithGoogle(page);

  await expect(page.getByRole("alert")).toHaveText("Google sign-in didn't finish. Nothing was saved.");
  expect((await account.client.from("profiles").select("*")).data).toEqual([]);
});

test("answers from a sign-up she left are not used when she later signs in", async ({ page }) => {
  const account = await signedInWithoutProfile("google-stale");
  await page.goto("/signup");
  await enterAgeConsentAndName(page, { dateOfBirth: "1998-04-20", name: "Ada" });
  await googleIsLeft(page);
  await continueWithGoogle(page);
  await expect(page.getByRole("heading", { name: "Google" })).toBeVisible();

  await page.goto("/signin");
  await googleSignsIn(page, account);
  await continueWithGoogle(page);

  await expect(page.getByRole("heading", { name: "When were you born?" })).toBeVisible();
  expect((await account.client.from("profiles").select("*")).data).toEqual([]);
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
