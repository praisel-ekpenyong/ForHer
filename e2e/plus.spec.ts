import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { phoneSignedInAs } from "./support/signup.ts";

// ForHer Plus during the pilot (issue #20; ADR-0004): the screen shows what
// Plus would include and its planned price, everything stays unlocked and
// nothing is charged, and "I'd pay for this" records a pilot event.

test("the Plus screen shows its contents and planned price, and the interest tap records an event", async ({ browser }) => {
  const account = await signedUp("plus-interest", "Adaeze");
  const phone = await phoneSignedInAs(browser, account, 1);

  await phone.goto("/plus");
  await expect(phone.getByRole("heading", { name: "ForHer Plus" })).toBeVisible();
  await expect(phone.getByText("More than 3 Circle Members in your Support Circle")).toBeVisible();
  await expect(phone.getByText("Pattern insights from your Logs")).toBeVisible();
  await expect(phone.getByText("A detailed Doctor Report")).toBeVisible();
  await expect(phone.getByText("Full meal plans")).toBeVisible();
  // The decided planned prices (PLUS_*_PRICE_NAIRA in src/plus/features.ts):
  // shown as planned, with the pilot's nothing-charged honesty next to it.
  await expect(
    phone.getByText("₦4,999 a month or ₦24,999 a year — save ₦34,989 a year versus monthly."),
  ).toBeVisible();
  await expect(phone.getByText(/nothing is charged/)).toBeVisible();

  await phone.getByRole("button", { name: "I'd pay for this" }).click();
  await expect(phone.getByText(/we've noted that you'd pay for ForHer Plus/)).toBeVisible();
  await expect(phone.getByRole("button", { name: "I'd pay for this" })).toBeDisabled();

  await expect
    .poll(async () => {
      const { data, error } = await account.client.from("events").select("event_name");
      expect(error).toBeNull();
      return (data ?? []).map((row) => row.event_name as string);
    }, { timeout: 20_000 })
    .toEqual(["plus-interest-tapped"]);
});

test("with Plus locked (after the pilot) the screen still shows, and safety and privacy are never behind it", async ({ page, seams }) => {
  await seams.lockPlus();
  await page.goto("/plus");
  await expect(page.getByRole("heading", { name: "ForHer Plus" })).toBeVisible();
  await expect(
    page.getByText("₦4,999 a month or ₦24,999 a year — save ₦34,989 a year versus monthly."),
  ).toBeVisible();

  // The free list (ADR-0004) is untouched by Plus: Comfort Mode still opens.
  await page.goto("/comfort");
  await expect(page.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
});
