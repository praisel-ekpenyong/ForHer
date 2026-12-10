import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

// The cycle rules module's output, wired into Home (issue #6): logging period
// days on the calendar is enough for Home to show her Period Window as a
// range, her past cycle lengths, the Irregular Cycle wording in place of a
// window, and the doctor note only when a recent cycle earns it. The rules
// themselves are covered by table-driven Vitest in src/cycle/rules.test.ts;
// this spec only proves the wiring.

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days)).toISOString().slice(0, 10);
}

/** Where the calendar is showing in this test; it opens on seams.startAt's month. */
interface CalendarView {
  year: number;
  month: number;
}

async function logFlowDay(page: Page, view: CalendarView, date: string): Promise<void> {
  const [year, month, day] = date.split("-").map(Number);
  const target = (year ?? 1970) * 12 + (month ?? 1);
  let current = view.year * 12 + view.month;
  while (current !== target) {
    if (current > target) {
      await page.getByRole("button", { name: "Previous month" }).click();
      current -= 1;
    } else {
      await page.getByRole("button", { name: "Next month" }).click();
      current += 1;
    }
  }
  view.year = year ?? view.year;
  view.month = month ?? view.month;

  // The comma is the weekday separator, so "3 September" cannot match the 13th or 23rd.
  await page.getByRole("button", { name: new RegExp(`, ${day} ${MONTHS[(month ?? 1) - 1]} ${year}`) }).click();
  await page.getByRole("group", { name: "Flow" }).getByRole("button", { name: "Medium" }).click();
}

/** Logs two flow days from a period start, as a period usually runs. */
async function logPeriod(page: Page, view: CalendarView, start: string): Promise<void> {
  await logFlowDay(page, view, start);
  await logFlowDay(page, view, addDays(start, 1));
}

test("home shows her Period Window as a range, with her past cycle lengths and no doctor note", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await page.goto("/calendar");

  const view: CalendarView = { year: 2026, month: 12 };
  for (const start of ["2026-09-03", "2026-10-01", "2026-10-29", "2026-11-26"]) {
    await logPeriod(page, view, start);
  }

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your Period Window" })).toBeVisible();
  await expect(
    page.getByText("Your next period is likely to start between 20 December 2026 and 28 December 2026."),
  ).toBeVisible();
  await expect(page.getByText("Your past cycles")).toBeVisible();
  await expect(page.getByText("3 September 2026: 28 days", { exact: true })).toBeVisible();
  await expect(page.getByText("29 October 2026: 28 days", { exact: true })).toBeVisible();
  await expect(page.getByText(/worth mentioning this to a doctor/)).toHaveCount(0);
  await expect(page.getByText(/Irregular Cycle/)).toHaveCount(0);
});

test("an irregular cycle replaces the window on home with honest wording, and earns the doctor note", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await page.goto("/calendar");

  const view: CalendarView = { year: 2026, month: 12 };
  for (const start of ["2026-09-10", "2026-10-01", "2026-11-05", "2026-12-03"]) {
    await logPeriod(page, view, start);
  }

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your Period Window" })).toBeVisible();
  await expect(page.getByText(/Irregular Cycle:/)).toBeVisible();
  await expect(page.getByText(/likely to start between/)).toHaveCount(0);
  await expect(page.getByText(/shorter than 24 days or longer than 38 days/)).toBeVisible();
  await expect(page.getByText("10 September 2026: 21 days", { exact: true })).toBeVisible();
});
