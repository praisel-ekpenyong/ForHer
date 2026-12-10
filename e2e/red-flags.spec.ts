import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

// Red Flags in a Log (issue #8): logging one stops self-care suggestions and
// points her to medical help at once — 112 and the nearest hospitals. An
// ordinary symptom, and any custom symptom, never does.

const groupButton = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name, exact: true });

const guidance = (page: Page) => page.getByRole("region", { name: "Get medical help now" });
const guidanceHospitals = (page: Page) =>
  page.getByRole("region", { name: "Hospitals with 24-hour emergency care" });

test("logging a Red Flag shows the medical-help guidance at once; an ordinary symptom does not", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await page.goto("/calendar");

  await expect(page.getByRole("heading", { name: "Your daily Log" })).toBeVisible();
  await expect(guidance(page)).toHaveCount(0);

  // An ordinary symptom: no guidance.
  await groupButton(page, "Symptoms", "Headache").click();
  await expect(groupButton(page, "Symptoms", "Headache")).toHaveAttribute("aria-pressed", "true");
  await expect(guidance(page)).toHaveCount(0);

  // A Red Flag: the guidance is there straight away, with 112 and hospitals.
  await groupButton(page, "Symptoms", "Fainting").click();
  await expect(guidance(page)).toBeVisible();
  await expect(guidance(page).getByText("You faint or feel like you are about to faint")).toBeVisible();
  await expect(guidance(page).getByText(/Call 112, or go to a hospital below/)).toBeVisible();
  await expect(guidanceHospitals(page).getByRole("listitem").first()).toBeVisible();

  await guidance(page).getByRole("button", { name: "Call 112" }).click();
  expect(await seams.openedLinks()).toEqual(["tel:112"]);

  // Clearing the Red Flag clears the guidance with it.
  await groupButton(page, "Symptoms", "Fainting").click();
  await expect(guidance(page)).toHaveCount(0);

  // Another Red Flag she can log, straight from the preset symptoms.
  await groupButton(page, "Symptoms", "Very heavy bleeding").click();
  await expect(guidance(page)).toBeVisible();
  await expect(guidance(page).getByText("You soak through a pad every hour for more than two hours")).toBeVisible();
});

test("a custom symptom never shows the guidance, whatever she calls it", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await page.goto("/calendar");

  await page.getByLabel("New symptom name").fill("Fainting feeling");
  await page.getByRole("button", { name: "Add symptom" }).click();
  await groupButton(page, "Symptoms", "Fainting feeling").click();
  await expect(groupButton(page, "Symptoms", "Fainting feeling")).toHaveAttribute("aria-pressed", "true");

  await expect(guidance(page)).toHaveCount(0);
});

test("the nearest hospital comes first in the guidance when she allowed location in setup", async ({ page, context, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 9.155, longitude: 7.325 }); // Kubwa

  await page.goto("/comfort/setup");
  await page.getByRole("button", { name: "Allow location" }).click();
  await expect(page.getByText("Location allowed")).toBeVisible();

  await page.goto("/calendar");
  await groupButton(page, "Symptoms", "Fainting").click();

  await expect(guidance(page)).toBeVisible();
  await expect(guidanceHospitals(page).getByRole("listitem").first()).toContainText("Placeholder Hospital Kubwa");
});
