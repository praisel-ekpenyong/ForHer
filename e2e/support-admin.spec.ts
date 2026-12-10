import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.ts";
import { makeStaff, signedUp } from "./support/accounts.ts";
import { phoneSignedInAs } from "./support/signup.ts";

// The support admin screen (issue #19): a staff account reaches it from her
// account settings, looks a User up by email, resets her App Lock PIN only
// after confirming her identity, and removes a Circle Member's number only
// after confirming that person asked. A normal account is turned away.

const DEVICE = "test-device-admin-ui";

test("staff look up an account, reset its PIN and remove a number, each after confirming", async ({ browser }) => {
  const staff = await signedUp("admin-ui-staff", "Staff");
  await makeStaff(staff);
  const target = await signedUp("admin-ui-target", "Adaeze");
  await target.client.rpc("set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE });
  const memberId = randomUUID();
  const { error } = await target.client.from("circle_members").insert({
    id: memberId, name: "Mum", phone: "+2348031234567", channel: "sms", wording: {}, heads_up: false,
    removed: false, updated_at: "2026-12-10T09:00:00Z",
  });
  expect(error).toBeNull();

  const page = await phoneSignedInAs(browser, staff, 1);
  await page.getByRole("link", { name: "Your account" }).click();
  await page.getByRole("link", { name: "Support admin" }).click();
  await expect(page.getByRole("heading", { name: "Support admin" })).toBeVisible();

  await page.getByLabel("Account email").fill(target.email);
  await page.getByRole("button", { name: "Look up account" }).click();
  await expect(page.getByText("Name: Adaeze")).toBeVisible();
  await expect(page.getByText("App Lock PIN: set")).toBeVisible();

  // No identity check ticked, no reset.
  const resetButton = page.getByRole("button", { name: "Reset App Lock PIN" });
  await expect(resetButton).toBeDisabled();
  await page.getByLabel(/checked this person's identity/).check();
  await resetButton.click();
  await expect(page.getByText("PIN removed. They can set a new PIN next time they sign in.")).toBeVisible();
  await expect(page.getByText("App Lock PIN: not set")).toBeVisible();

  const status = await target.client.rpc("app_lock_status", { p_device_id: DEVICE });
  expect(status.data).toMatchObject({ has_pin: false });

  await page.getByRole("button", { name: "Show Circle Members" }).click();
  await expect(page.getByText("Mum", { exact: true })).toBeVisible();
  await expect(page.getByText("Phone number on file")).toBeVisible();
  const removeButton = page.getByRole("button", { name: "Remove number" });
  await expect(removeButton).toBeDisabled();
  await page.getByLabel(/asked us to remove their number/).check();
  await removeButton.click();
  await expect(page.getByText("This person's number was already removed.")).toBeVisible();

  const stored = await target.client.from("circle_members").select("phone, removed").eq("id", memberId).single();
  expect(stored.data).toEqual({ phone: null, removed: true });
});

test("a normal account is turned away and sees no support admin link", async ({ browser }) => {
  const user = await signedUp("admin-ui-user", "Funmi");

  const page = await phoneSignedInAs(browser, user, 1);
  await page.goto("/admin");
  await expect(
    page.getByText("This account is not a support staff account, so support admin isn't available here."),
  ).toBeVisible();
  await expect(page.getByLabel("Account email")).toHaveCount(0);

  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Support admin" })).toHaveCount(0);
});
