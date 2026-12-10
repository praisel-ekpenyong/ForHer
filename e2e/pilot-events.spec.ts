import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { rowsReferencing } from "./support/admin.ts";
import { newClient, signedUp } from "./support/accounts.ts";
import { addCircleMember } from "./support/circle.ts";
import { newEmail, signInEmailTo, untilAnotherCodeCanBeSent } from "./support/mail.ts";
import { phoneSignedInAs, signUp, skipAddingSomeone } from "./support/signup.ts";

// Pilot events from the real features (issue #20, ADR-0005): each listed
// action, taken in the app, writes a first-party event row — its name (the
// Support Request's kind rides inside the name) and nothing else. These
// assert the server rows, not just the on-phone queue.

function openedLinks(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => [...(window.__FORHER_E2E__?.opened ?? [])]);
}

function messageOf(link: string): string {
  return decodeURIComponent(new URLSearchParams(link.split("?")[1]).get(link.startsWith("sms:") ? "body" : "text") ?? "");
}

const ADA = { name: "Ada", phone: "0703 765 4321", channel: "WhatsApp" } as const;

/** Every event name on the server for this account, oldest first. */
async function eventNames(client: ReturnType<typeof newClient>): Promise<string[]> {
  const { data, error } = await client.from("events").select("event_name").order("occurred_at");
  expect(error).toBeNull();
  return (data ?? []).map((row) => row.event_name as string);
}

test("finishing sign-up in the app writes onboarding-completed, and the row has no health fields", async ({ page }) => {
  const email = newEmail("pilot-onboarding");
  await signUp(page, { email, name: "Ada" });
  await skipAddingSomeone(page);

  // A second client signed in as her reads the server rows.
  await untilAnotherCodeCanBeSent(email);
  const client = newClient();
  const asked = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  expect(asked.error).toBeNull();
  const { code } = await signInEmailTo(email, 1);
  const verified = await client.auth.verifyOtp({ email, token: code, type: "email" });
  expect(verified.error).toBeNull();

  await expect.poll(() => eventNames(client), { timeout: 20_000 }).toEqual(["onboarding-completed"]);

  const { data, error } = await client.from("events").select("*").single<Record<string, string>>();
  expect(error).toBeNull();
  expect(Object.keys(data ?? {}).sort()).toEqual(["event_name", "id", "occurred_at", "user_id"]);
});

test("using the features writes their events: Circle Member, Invite, Comfort Mode, Support Request, Period Prep, Doctor Report, Plus interest", async ({ browser }) => {
  const account = await signedUp("pilot-features", "Adaeze");
  const phone = await phoneSignedInAs(browser, account, 1);

  // Circle Member added.
  await phone.goto("/circle");
  await addCircleMember(phone, ADA);

  // Circle Invite sent (from her phone, through Dispatch).
  await phone.getByRole("button", { name: "Send Circle Invite" }).first().click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(1);
  expect((await openedLinks(phone))[0]).toContain("wa.me/2347037654321");

  // Comfort Mode opened, and a Support Request sent from it (kind: call-me).
  // (A fresh page load resets the Dispatch recorder, so links are counted
  // per page load, as in support-request.spec.ts.)
  await phone.goto("/comfort");
  await expect(phone.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();
  await phone.getByRole("button", { name: /Ada/ }).first().click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(1);
  expect(messageOf((await openedLinks(phone))[0] ?? "")).toContain("Please call me when you can.");

  // Period Prep opened.
  await phone.goto("/period-prep");
  await expect(phone.getByRole("heading", { name: "Period Prep" })).toBeVisible();

  // Doctor Report generated (the share/save step that follows may download).
  await phone.goto("/account");
  const download = phone.waitForEvent("download", { timeout: 5_000 }).catch(() => null);
  await phone.getByRole("button", { name: "Share or save Doctor Report (PDF)" }).click();
  await download;

  // Plus interest tapped.
  await phone.goto("/plus");
  await phone.getByRole("button", { name: "I'd pay for this" }).click();
  await expect(phone.getByText(/we've noted that you'd pay/)).toBeVisible();

  const expected = [
    "circle-member-added",
    "circle-invite-sent",
    "comfort-mode-opened",
    "support-request-sent:call-me",
    "period-prep-opened",
    "doctor-report-generated",
    "plus-interest-tapped",
  ];
  await expect
    .poll(async () => {
      const names = await eventNames(account.client);
      return expected.every((name) => names.includes(name));
    }, { timeout: 30_000 })
    .toBe(true);
});

test("an Acknowledgement reaching her phone writes acknowledgement-received", async ({ browser }) => {
  const account = await signedUp("pilot-ack", "Adaeze");
  const phone = await phoneSignedInAs(browser, account, 1);

  await phone.goto("/circle");
  await addCircleMember(phone, ADA);
  await phone.goto("/comfort");
  await phone.getByRole("button", { name: /Ada/ }).first().click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(1);
  const token = /\/on-it\/([0-9a-f]+)/.exec(messageOf((await openedLinks(phone))[0] ?? ""))?.[1] ?? "";
  expect(token.length).toBeGreaterThan(0);

  const member = await (await browser.newContext()).newPage();
  await member.goto(`/on-it/${token}`);
  await member.getByRole("button", { name: "On it" }).click();
  await expect(member.getByText("You've let Adaeze know you're on it.")).toBeVisible();

  // Back on her phone the next sync receives it — and records the event.
  await expect
    .poll(async () => {
      await phone.bringToFront();
      await phone.reload().catch(() => undefined);
      return eventNames(account.client);
    }, { timeout: 30_000 })
    .toContain("acknowledgement-received");
});

test("events made offline queue on the phone and sync when she is back online", async ({ browser }) => {
  const account = await signedUp("pilot-offline", "Bisi");
  const phone = await phoneSignedInAs(browser, account, 1);

  // App Lock opens only on a fresh answer from the server (ADR-0009), so she
  // opens ForHer online, then loses her connection.
  await phone.goto("/");
  await expect(phone.getByRole("link", { name: "Period Prep" })).toBeVisible();
  await phone.context().setOffline(true);
  await phone.getByRole("link", { name: "Period Prep" }).click();
  await expect(phone.getByRole("heading", { name: "Period Prep" })).toBeVisible();
  await phone.getByRole("link", { name: "Back to home" }).click();
  await phone.getByRole("link", { name: "Comfort Mode", exact: true }).click();
  await expect(phone.getByRole("heading", { name: "Comfort Mode" })).toBeVisible();

  await expect.poll(() => eventNames(account.client), { timeout: 10_000 }).toEqual([]);
  await phone.context().setOffline(false);
  await phone.reload();
  await expect
    .poll(async () => {
      const names = await eventNames(account.client);
      return ["period-prep-opened", "comfort-mode-opened"].every((name) => names.includes(name));
    }, { timeout: 30_000 })
    .toBe(true);
});

test("Quick Wipe removes her events from the server", async ({ browser }) => {
  const account = await signedUp("pilot-wipe", "Chidi");
  const inserted = await account.client.from("events").insert({
    event_name: "comfort-mode-opened",
    occurred_at: new Date().toISOString(),
  });
  expect(inserted.error).toBeNull();

  const phone = await phoneSignedInAs(browser, account, 1);
  await phone.goto("/account");
  await phone.getByRole("button", { name: "Quick Wipe" }).first().click();
  await phone.getByRole("button", { name: "Yes, wipe everything" }).click();
  await expect(phone.getByRole("link", { name: "Create your account" })).toBeVisible({ timeout: 30_000 });

  await expect.poll(async () => (await rowsReferencing(account.userId))["events"], { timeout: 30_000 }).toBe(0);
});
