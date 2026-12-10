import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { newEmail } from "./support/mail.ts";
import { phoneSignedInAs, signUp, skipAddingSomeone } from "./support/signup.ts";

// Support Circle with an account (#10), against local Supabase: onboarding's
// optional "add one person" step, and her Support Circle following her to a
// new phone.

const card = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });

test("after signing up she is offered to add one person, and can skip it", async ({ page }) => {
  await signUp(page, { email: newEmail("circle-skip"), name: "Ada" });

  await skipAddingSomeone(page);

  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Support Circle" }).click();
  await expect(page.getByText("No one in your Support Circle yet.")).toBeVisible();
});

test("she adds one person she'd call on a bad day while signing up", async ({ page, seams }) => {
  await signUp(page, { email: newEmail("circle-first"), name: "Bisi" });
  await expect(page.getByRole("heading", { name: "Add one person you'd call on a bad day" })).toBeVisible();

  await page.getByLabel("Name").fill("Sister");
  await page.getByLabel("Phone number").fill("0805 111 2222");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page).toHaveURL("/circle");
  await expect(card(page, "Sister")).toContainText("0805 111 2222");
  expect(await seams.openedLinks()).toEqual([]);
});

test("her Support Circle follows her to a new phone, and so does a removal", async ({ browser }) => {
  const chi = await signedUp("circle-sync", "Chi");
  const rows = async () => (await chi.client.from("circle_members").select("name, removed")).data ?? [];
  const phone = await phoneSignedInAs(browser, chi, 1);
  await phone.getByRole("link", { name: "Support Circle" }).click();
  for (const [name, number] of [["Mum", "0803 123 4567"], ["Ada", "0703 765 4321"]] as const) {
    await phone.getByRole("link", { name: "Add someone" }).click();
    await phone.getByLabel("Name").fill(name);
    await phone.getByLabel("Phone number").fill(number);
    await phone.getByRole("button", { name: "Save" }).click();
    await expect(card(phone, name)).toBeVisible();
  }
  await expect.poll(async () => (await rows()).length).toBe(2);

  const newPhone = await phoneSignedInAs(browser, chi, 2);
  await newPhone.getByRole("link", { name: "Support Circle" }).click();
  await expect(card(newPhone, "Mum")).toContainText("0803 123 4567");
  await expect(card(newPhone, "Ada")).toContainText("0703 765 4321");

  await newPhone.getByRole("listitem").filter({ hasText: "Mum" }).getByRole("button", { name: "Remove" }).click();
  await card(newPhone, "Mum").getByRole("button", { name: "Yes, remove" }).click();
  await expect.poll(async () => (await rows()).filter((row) => row.removed).length).toBe(1);

  await phone.reload();
  await expect(card(phone, "Mum")).toHaveCount(0);
  await expect(card(phone, "Ada")).toBeVisible();
});
