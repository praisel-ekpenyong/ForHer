import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { newClient, signedUp } from "./support/accounts.ts";
import { newEmail, signInEmailTo, untilAnotherCodeCanBeSent } from "./support/mail.ts";
import { enterAgeConsentAndName, phoneSignedInAs, skipAddingSomeone } from "./support/signup.ts";

// Logging period days (issue #5): on her calendar, offline, and on a new
// phone. Flows are logged on this phone first and sync to Supabase
// (ADR-0005).

/** Today's date in Nigeria as parts, for finding today on the calendar. */
function lagosDay(when: Date): { date: string; label: RegExp } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(when);
  const part = (type: string) => parts.find((candidate) => candidate.type === type)?.value ?? "";
  const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "Africa/Lagos" }).format(when);
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    label: new RegExp(`, ${Number(part("day"))} ${monthName} ${part("year")}`),
  };
}

const todayInLagos = () => lagosDay(new Date());
const yesterdayInLagos = () => lagosDay(new Date(Date.now() - 86_400_000));

const flowButton = (page: Page, flow: string) =>
  page.getByRole("group", { name: "Flow" }).getByRole("button", { name: flow, exact: true });

const dayButton = (page: Page, label: RegExp) => page.getByRole("button", { name: label });

test("she logs, changes and removes flow for a day, and the calendar shows it", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  await page.goto("/calendar");

  await expect(page.getByRole("heading", { name: "Your daily Log" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "December 2026", exact: true })).toBeVisible();

  // A day that has not happened yet cannot be logged.
  await dayButton(page, /, 11 December 2026/).click();
  await expect(page.getByText("That day has not happened yet.")).toBeVisible();
  await expect(flowButton(page, "Light")).toHaveCount(0);

  // Logging a past day marks it on the calendar.
  await dayButton(page, /, 8 December 2026/).click();
  await flowButton(page, "Light").click();
  await expect(flowButton(page, "Light")).toHaveAttribute("aria-pressed", "true");
  await expect(dayButton(page, /, 8 December 2026, period day, Light flow/)).toBeVisible();

  // Changing her mind changes that day, not a new one.
  await flowButton(page, "Very heavy").click();
  await expect(dayButton(page, /, 8 December 2026, period day, Very heavy flow/)).toBeVisible();
  await expect(dayButton(page, /, 8 December 2026, period day, Light flow/)).toHaveCount(0);

  // Logged days stay logged when she leaves and comes back.
  await page.reload();
  await expect(dayButton(page, /, 8 December 2026, period day, Very heavy flow/)).toBeVisible();

  // And she can remove a day's flow again.
  await dayButton(page, /, 8 December 2026/).click();
  await page.getByRole("button", { name: "Remove this day's Log" }).click();
  await expect(page.getByText("Nothing logged for this day yet.")).toBeVisible();
  await expect(dayButton(page, /period day/)).toHaveCount(0);
});

test("onboarding asks when her last period started and how long her cycle is, and her Profile keeps both", async ({
  page,
  seams,
}) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  const email = newEmail("period-onboarding");

  await page.goto("/signup");
  await enterAgeConsentAndName(page, {
    dateOfBirth: "1998-04-20",
    name: "Ada",
    lastPeriodStart: "2026-11-20",
    typicalCycleLength: "28",
  });
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByLabel("Code").fill((await signInEmailTo(email)).code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await skipAddingSomeone(page);

  // Her Profile holds what she told onboarding.
  const client = newClient();
  await untilAnotherCodeCanBeSent(email);
  await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  await client.auth.verifyOtp({ email, token: (await signInEmailTo(email, 1)).code, type: "email" });
  const profile = await client
    .from("profiles")
    .select("last_period_start, typical_cycle_length")
    .single<{ last_period_start: string; typical_cycle_length: number }>();
  expect(profile.data).toEqual({ last_period_start: "2026-11-20", typical_cycle_length: 28 });
});

test("onboarding lets her say she is not sure about her last period", async ({ page, seams }) => {
  await seams.startAt(new Date("2026-12-10T09:00:00Z"));
  const email = newEmail("period-notsure");

  await page.goto("/signup");
  await enterAgeConsentAndName(page, {
    dateOfBirth: "1998-04-20",
    name: "Bisi",
    periodNotSure: true,
  });
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code").fill((await signInEmailTo(email)).code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await skipAddingSomeone(page);

  const client = newClient();
  await untilAnotherCodeCanBeSent(email);
  await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  await client.auth.verifyOtp({ email, token: (await signInEmailTo(email, 1)).code, type: "email" });
  const profile = await client
    .from("profiles")
    .select("last_period_start, typical_cycle_length")
    .single<{ last_period_start: string | null; typical_cycle_length: number | null }>();
  expect(profile.data).toEqual({ last_period_start: null, typical_cycle_length: null });
});

test("what she logs offline syncs automatically once she is back online", async ({ browser }) => {
  const ada = await signedUp("period-offline", "Ada");
  const phone = await phoneSignedInAs(browser, ada, 1);
  await phone.goto("/calendar");

  const today = todayInLagos();
  const flowOnServer = async () =>
    (await ada.client.from("logs").select("flow, removed").eq("date", today.date).maybeSingle<{
      flow: string | null;
      removed: boolean;
    }>()).data ?? null;

  await phone.context().setOffline(true);
  await dayButton(phone, today.label).click();
  await flowButton(phone, "Medium").click();
  await expect(flowButton(phone, "Medium")).toHaveAttribute("aria-pressed", "true");
  expect(await flowOnServer()).toBeNull();

  await phone.context().setOffline(false);
  await expect.poll(flowOnServer).toMatchObject({ flow: "medium", removed: false });
});

test("signing in on a second phone restores all her period days", async ({ browser }) => {
  const bisi = await signedUp("period-restore", "Bisi");
  const phone = await phoneSignedInAs(browser, bisi, 1);
  const today = todayInLagos();
  const yesterday = yesterdayInLagos();

  await phone.goto("/calendar");
  await dayButton(phone, yesterday.label).click();
  await flowButton(phone, "Light").click();
  // Today is the month's last day only on the last day of a month: make sure
  // today's month is showing (it is, without navigating elsewhere).
  await dayButton(phone, today.label).click();
  await flowButton(phone, "Heavy").click();
  await expect
    .poll(async () => (await bisi.client.from("logs").select("id")).data?.length)
    .toBe(2);

  const newPhone = await phoneSignedInAs(browser, bisi, 2);
  await newPhone.goto("/calendar");
  await expect(dayButton(newPhone, /Light flow/)).toBeVisible();
  await expect(dayButton(newPhone, /Heavy flow/)).toBeVisible();
});
