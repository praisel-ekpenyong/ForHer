import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { phoneSignedInAs } from "./support/signup.ts";

// The full daily Log (issue #7): flow, pain and where it hurts, symptoms
// (preset and her own), mood, pain relief yes/no and notes -- for today and
// past days, editable and removable, offline and syncing like flow days.

const dayButton = (page: Page, label: RegExp) => page.getByRole("button", { name: label });
const groupButton = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name, exact: true });

test("she logs every field for a past day, edits it, and removes it", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await page.goto("/calendar");

  await expect(page.getByRole("heading", { name: "Your daily Log" })).toBeVisible();

  await dayButton(page, /, 8 December 2026/).click();
  await expect(page.getByText("Nothing logged for this day yet.")).toBeVisible();

  await groupButton(page, "Flow", "Medium").click();
  await groupButton(page, "Pain, 0 to 10", "7").click();
  await expect(groupButton(page, "Pain, 0 to 10", "7")).toHaveAttribute("aria-pressed", "true");
  await groupButton(page, "Where it hurts", "Lower belly").click();
  await groupButton(page, "Where it hurts", "Lower back").click();
  await groupButton(page, "Symptoms", "Headache").click();
  await groupButton(page, "Symptoms", "Nausea").click();
  await groupButton(page, "Mood", "Low").click();
  await groupButton(page, "Took pain relief", "Yes").click();
  await page.getByLabel("Notes").fill("Stayed home and rested.");
  await page.getByRole("button", { name: "Save notes" }).click();
  await expect(page.getByLabel("Notes")).toHaveValue("Stayed home and rested.");
  await expect(dayButton(page, /, 8 December 2026, period day, Medium flow/)).toBeVisible();

  // Her own symptom: create it, pick it, rename it, then delete it.
  await page.getByLabel("New symptom name").fill("Zobo cravings");
  await page.getByRole("button", { name: "Add symptom" }).click();
  await groupButton(page, "Symptoms", "Zobo cravings").click();
  await expect(groupButton(page, "Symptoms", "Zobo cravings")).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Rename Zobo cravings" }).click();
  await page.getByLabel("New name for Zobo cravings").fill("Zobo days");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(groupButton(page, "Symptoms", "Zobo days")).toBeVisible();

  // Logged fields stay logged when she leaves and comes back.
  await page.reload();
  await dayButton(page, /, 8 December 2026/).click();
  await expect(groupButton(page, "Pain, 0 to 10", "7")).toHaveAttribute("aria-pressed", "true");
  await expect(groupButton(page, "Symptoms", "Zobo days")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Notes")).toHaveValue("Stayed home and rested.");

  // Editing changes that day's Log, not a new one.
  await groupButton(page, "Pain, 0 to 10", "3").click();
  await groupButton(page, "Took pain relief", "No").click();
  await expect(groupButton(page, "Pain, 0 to 10", "3")).toHaveAttribute("aria-pressed", "true");
  await expect(groupButton(page, "Took pain relief", "No")).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Delete Zobo days" }).click();
  await expect(groupButton(page, "Symptoms", "Zobo days")).toHaveCount(0);

  await page.getByRole("button", { name: "Remove this day's Log" }).click();
  await expect(page.getByText("Nothing logged for this day yet.")).toBeVisible();
  await expect(dayButton(page, /period day|logged/)).toHaveCount(0);
});

test("she logs pain for today with no flow, and it syncs once back online", async ({ browser }) => {
  const ada = await signedUp("full-log-offline", "Ada");
  const phone = await phoneSignedInAs(browser, ada, 1);
  await phone.goto("/calendar");

  const todayParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" })
    .format(new Date())
    .split("-");
  const today = `${todayParts[0]}-${todayParts[1]}-${todayParts[2]}`;
  const logOnServer = async () =>
    (await ada.client.from("logs").select("flow, pain_score, pain_relief_taken, notes, removed").eq("date", today).maybeSingle<{
      flow: string | null;
      pain_score: number | null;
      pain_relief_taken: boolean | null;
      notes: string | null;
      removed: boolean;
    }>()).data ?? null;
  const symptomsOnServer = async () =>
    (await ada.client.from("custom_symptoms").select("name")).data ?? [];

  await phone.context().setOffline(true);
  const todayButton = phone.getByRole("button", { name: new RegExp(`, ${Number(todayParts[2])} `) }).first();
  await todayButton.click();
  await groupButton(phone, "Pain, 0 to 10", "5").click();
  await groupButton(phone, "Took pain relief", "Yes").click();
  await phone.getByLabel("Notes").fill("All-day cramps.");
  await phone.getByRole("button", { name: "Save notes" }).click();
  await phone.getByLabel("New symptom name").fill("Abuja heat");
  await phone.getByRole("button", { name: "Add symptom" }).click();
  await groupButton(phone, "Symptoms", "Abuja heat").click();
  expect(await logOnServer()).toBeNull();

  await phone.context().setOffline(false);
  await expect.poll(logOnServer).toMatchObject({
    flow: null,
    pain_score: 5,
    pain_relief_taken: true,
    notes: "All-day cramps.",
    removed: false,
  });
  await expect.poll(symptomsOnServer).toEqual([{ name: "Abuja heat" }]);
});
