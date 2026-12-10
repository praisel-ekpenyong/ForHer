import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { addCircleMember } from "./support/circle.ts";
import { phoneSignedInAs } from "./support/signup.ts";
import { expectStoredList } from "./support/storage.ts";

// Period Prep (issue #16): the screen the discreet notification opens —
// Comfort Mode ready, a restock reminder, meals she liked, and Circle
// Heads-up prompts for opted-in members only, opening a pre-filled
// WhatsApp/SMS link through Dispatch. Turning notifications on stores the
// subscription (the e2e build fakes the browser registrar, stores for real).

async function openedLinksOn(phone: Page): Promise<string[]> {
  return phone.evaluate(() => [...(window.__FORHER_E2E__?.opened ?? [])]);
}

test("Period Prep shows her restock, liked meals and opted-in Heads-up prompts, and sends from her phone", async ({ browser }) => {
  const ada = await signedUp("period-prep-screen", "Ada");
  const phone = await phoneSignedInAs(browser, ada, 1);

  await phone.goto("/meals");
  await phone.getByRole("article").filter({ has: phone.getByRole("heading", { name: "Moi moi" }) })
    .getByRole("button", { name: "I like this" }).click();
  await phone.getByRole("article").filter({ has: phone.getByRole("heading", { name: "Pepper soup" }) })
    .getByRole("button", { name: "I like this" }).click();
  await phone.getByRole("group", { name: "What you use" }).getByLabel("Pads").check();
  // The screen shows a tick before it is saved: wait, or leaving the page can lose it.
  await expectStoredList(phone, "liked-meals", ["moi-moi", "pepper-soup"]);
  await expectStoredList(phone, "essentials", ["pads"]);

  await phone.goto("/circle");
  await addCircleMember(phone, { name: "Adaeze", phone: "0803 123 4567", channel: "WhatsApp", headsUp: true });
  await phone.getByRole("link", { name: "Add someone" }).click();
  await phone.getByLabel("Name").fill("Bisi");
  await phone.getByLabel("Phone number").fill("0909 000 1111");
  await phone.getByRole("radio", { name: "SMS" }).check();
  await phone.getByRole("button", { name: "Save" }).click();
  await expect(phone.getByRole("heading", { name: "Bisi" })).toBeVisible();

  await phone.goto("/period-prep");
  await expect(phone.getByRole("heading", { name: "Period Prep", level: 1 })).toBeVisible();
  await expect(phone.getByText("Your Comfort Mode is ready.")).toBeVisible();
  await expect(phone.getByRole("link", { name: "Open Comfort Mode" })).toBeVisible();

  await expect(phone.getByRole("heading", { name: "Restock reminder" })).toBeVisible();
  await expect(phone.getByText("Pads", { exact: true })).toBeVisible();

  await expect(phone.getByRole("heading", { name: "Meals you like" })).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Moi moi" })).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Pepper soup" })).toBeVisible();

  await expect(phone.getByRole("heading", { name: "Circle Heads-up" })).toBeVisible();
  await expect(phone.getByRole("button", { name: "Send a Circle Heads-up to Adaeze" })).toBeVisible();
  await expect(phone.getByRole("button", { name: "Send a Circle Heads-up to Bisi" })).toHaveCount(0);

  await phone.getByRole("button", { name: "Send a Circle Heads-up to Adaeze" }).click();
  const expectedText =
    "Hi Adaeze, I wanted to let you know I may not be feeling well over the next few days. A check-in would mean a lot.";
  await expect.poll(() => openedLinksOn(phone)).toEqual([
    `https://wa.me/2348031234567?text=${encodeURIComponent(expectedText)}`,
  ]);
});

test("she can turn Period Prep notifications on and off, and the subscription is stored", async ({ browser }) => {
  const bisi = await signedUp("period-prep-toggle", "Bisi");
  const phone = await phoneSignedInAs(browser, bisi, 1);

  const storedSubscriptions = async () =>
    (await bisi.client.from("push_subscriptions").select("endpoint")).data ?? [];
  const periodPrepOn = async () =>
    (await bisi.client.from("profiles").select("period_prep_on").single<{ period_prep_on: boolean }>()).data
      ?.period_prep_on;

  await phone.goto("/account");
  await expect(phone.getByText("Period Prep notifications are off.")).toBeVisible();

  await phone.getByRole("button", { name: "Turn on Period Prep notifications" }).click();
  await expect(phone.getByText("Period Prep notifications are on.")).toBeVisible();
  await expect.poll(storedSubscriptions).toEqual([{ endpoint: "https://push.example/e2e-phone" }]);
  await expect.poll(periodPrepOn).toBe(true);
  expect(await phone.evaluate(() => [...(window.__FORHER_E2E__?.pushCalls ?? [])])).toEqual([
    "permission",
    "subscribe",
  ]);

  await phone.getByRole("button", { name: "Turn off Period Prep notifications" }).click();
  await expect(phone.getByText("Period Prep notifications are off.")).toBeVisible();
  await expect.poll(storedSubscriptions).toEqual([]);
  await expect.poll(periodPrepOn).toBe(false);
});
