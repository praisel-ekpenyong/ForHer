import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { phoneSignedInAs } from "./support/signup.ts";
import { expectStoredList } from "./support/storage.ts";

// Meals and essentials (#15): she browses meal ideas, marks the ones she
// likes, and lists the essentials she uses. Both stay on her phone, and sync
// once she is signed in.

const meal = (page: Page, title: string) =>
  page.getByRole("article").filter({ has: page.getByRole("heading", { name: title }) });

test("she opens food and essentials from the home screen and sees meal ideas", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Food and essentials" }).click();

  await expect(page.getByRole("heading", { name: "Food and essentials", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pepper soup" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Moi moi" })).toBeVisible();
  await expect(page.getByText("Placeholder content: not yet reviewed by a nutritionist.")).toBeVisible();
});

test("the meals she likes stay liked, and she can unlike them", async ({ page }) => {
  await page.goto("/meals");
  const like = meal(page, "Moi moi").getByRole("button", { name: "I like this" });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");

  await expectStoredList(page, "liked-meals", ["moi-moi"]);
  await page.reload();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(meal(page, "Pepper soup").getByRole("button", { name: "I like this" })).toHaveAttribute("aria-pressed", "false");

  await like.click();
  await expectStoredList(page, "liked-meals", []);
  await page.reload();
  await expect(like).toHaveAttribute("aria-pressed", "false");
});

test("she lists the essentials she uses, and can change them later", async ({ page }) => {
  await page.goto("/meals");
  const essentials = page.getByRole("group", { name: "What you use" });
  await essentials.getByLabel("Pads").check();
  await essentials.getByLabel("Pain relief").check();

  await expectStoredList(page, "essentials", ["pads", "pain-relief"]);
  await page.reload();
  await expect(essentials.getByLabel("Pads")).toBeChecked();
  await expect(essentials.getByLabel("Pain relief")).toBeChecked();
  await expect(essentials.getByLabel("Tampons")).not.toBeChecked();
  await expect(essentials.getByLabel("Menstrual cup")).not.toBeChecked();

  await essentials.getByLabel("Pads").uncheck();
  await essentials.getByLabel("Menstrual cup").check();
  await expectStoredList(page, "essentials", ["pain-relief", "cup"]);
  await page.reload();
  await expect(essentials.getByLabel("Pads")).not.toBeChecked();
  await expect(essentials.getByLabel("Menstrual cup")).toBeChecked();
});

test("what she sets on one phone is there when she signs in on another", async ({ browser }) => {
  const ada = await signedUp("meals-sync", "Ada");
  const phone = await phoneSignedInAs(browser, ada, 1);
  await phone.getByRole("link", { name: "Food and essentials" }).click();
  await meal(phone, "Moi moi").getByRole("button", { name: "I like this" }).click();
  await phone.getByRole("group", { name: "What you use" }).getByLabel("Tampons").check();
  await expect.poll(async () => (await ada.client.from("preferences").select("key")).data?.length).toBe(2);

  const newPhone = await phoneSignedInAs(browser, ada, 2);
  await newPhone.getByRole("link", { name: "Food and essentials" }).click();

  await expect(meal(newPhone, "Moi moi").getByRole("button", { name: "I like this" })).toHaveAttribute("aria-pressed", "true");
  await expect(newPhone.getByRole("group", { name: "What you use" }).getByLabel("Tampons")).toBeChecked();
  await expect(newPhone.getByRole("group", { name: "What you use" }).getByLabel("Pads")).not.toBeChecked();
});

test("what she changes offline syncs once she is back online", async ({ browser }) => {
  const bisi = await signedUp("meals-offline", "Bisi");
  const phone = await phoneSignedInAs(browser, bisi, 1);
  await phone.getByRole("link", { name: "Food and essentials" }).click();
  const likedOnServer = async () =>
    (await bisi.client.from("preferences").select("ids").eq("key", "liked-meals").maybeSingle<{ ids: string[] }>()).data?.ids ?? [];

  await phone.context().setOffline(true);
  await meal(phone, "Pepper soup").getByRole("button", { name: "I like this" }).click();
  await expect(meal(phone, "Pepper soup").getByRole("button", { name: "I like this" })).toHaveAttribute("aria-pressed", "true");

  await phone.context().setOffline(false);

  await expect.poll(likedOnServer).toEqual(["pepper-soup"]);
});
