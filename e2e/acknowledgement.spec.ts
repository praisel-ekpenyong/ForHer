import { createHash } from "node:crypto";
import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp, type TestAccount } from "./support/accounts.ts";
import { addCircleMember } from "./support/circle.ts";
import { phoneSignedInAs } from "./support/signup.ts";

// The Acknowledgement page (issue #12): a Circle Member with a smartphone
// taps the link in a Support Request, sees only the User's display name and
// the discreet request text, and taps "On it" — no account, no app. She
// sees "On it" with the member's name when her app next syncs (on opening
// or regaining focus). Expired and unknown links say the same nothing.

function openedLinks(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => [...(window.__FORHER_E2E__?.opened ?? [])]);
}

function messageOf(link: string): string {
  return decodeURIComponent(new URLSearchParams(link.split("?")[1]).get(link.startsWith("sms:") ? "body" : "text") ?? "");
}

function tokenOf(link: string): string {
  return /\/on-it\/([0-9a-f]+)/.exec(messageOf(link))?.[1] ?? "";
}

const ADA = { name: "Ada", phone: "0703 765 4321", channel: "WhatsApp" } as const;
const BISI = { name: "Bisi", phone: "0803 123 4567", channel: "WhatsApp" } as const;
const NEUTRAL_HEADING = "This link isn't working";

/** Sends one request from Comfort Mode the real way and returns its "On it" token. */
async function sendAndToken(phone: Page, memberName: RegExp): Promise<string> {
  await phone.getByRole("button", { name: memberName }).click();
  await expect.poll(() => openedLinks(phone)).not.toHaveLength(0);
  const [link] = await openedLinks(phone);
  const token = tokenOf(link ?? "");
  expect(token.length).toBeGreaterThan(0);
  return token;
}

/**
 * Foregrounds her phone as the OS would when she comes back to ForHer:
 * a visible visibilitychange and a window focus. Playwright's bringToFront
 * alone fires neither across separate browser contexts (her page never
 * stopped being "visible" there), so the sync those events trigger in
 * src/sync/background.ts would never run — the same simulation
 * app-lock.spec.ts uses to background and foreground a tab.
 */
async function foreground(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
}

/** Opens a link as the Circle Member would: a fresh browser, signed in as nobody. */
async function memberOpens(browser: Browser, path: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  return page;
}

test("member taps On it, and the User sees On it with her name", async ({ browser }) => {
  const account = await signedUp("ack-onit-user", "Adaeze");
  const phone = await phoneSignedInAs(browser, account, 1);

  await phone.goto("/circle");
  await addCircleMember(phone, ADA);
  await phone.goto("/comfort");
  const token = await sendAndToken(phone, /Ada/);

  // Comfort Mode shows nothing from her history (#61): no recent-requests
  // list behind the PIN-free exemption. That list is on Home, behind App Lock.
  await expect(phone.getByRole("heading", { name: "Your recent requests" })).toHaveCount(0);
  await phone.goto("/");
  await expect(phone.getByRole("heading", { name: "Your recent requests" })).toBeVisible();

  // Before anyone taps: Sent, with the honest note about phones that can't confirm.
  await expect(phone.getByText("Sent", { exact: true })).toBeVisible();
  await expect(phone.getByText(/Some people can't confirm from their phone/)).toBeVisible();

  const member = await memberOpens(browser, `/on-it/${token}`);
  await expect(member.getByRole("heading", { name: "Adaeze" })).toBeVisible();
  await expect(member.getByText("Please call me when you can.")).toBeVisible();

  // Only her display name and the request text (and the button): nothing
  // from her history, her Support Circle, or anywhere else in ForHer.
  const shown = (await member.locator("body").innerText())
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  expect(shown).toEqual(["Adaeze", "Please call me when you can.", "On it"]);

  await member.getByRole("button", { name: "On it" }).click();
  await expect(member.getByText("You've let Adaeze know you're on it.")).toBeVisible();
  await expect(member.getByRole("button", { name: "On it" })).toHaveCount(0);

  // Back on her phone: regaining focus refreshes her requests to On it · Ada.
  await expect
    .poll(async () => {
      await phone.bringToFront();
      await foreground(phone);
      return phone.getByText("On it · Ada", { exact: true }).isVisible().catch(() => false);
    }, { timeout: 10_000 })
    .toBe(true);

  // The recording is on the server too, against her request and that member.
  const requestId = await account.client.from("support_requests").select("id").single<{ id: string }>();
  expect(requestId.error).toBeNull();
  const ack = await account.client
    .from("acknowledgements")
    .select("request_id, member_name")
    .single<{ request_id: string; member_name: string }>();
  expect(ack.error).toBeNull();
  expect(ack.data).toEqual({ request_id: requestId.data?.id, member_name: "Ada" });

  // Opening the link again says she already knows, and offers no second tap.
  await member.reload();
  await expect(member.getByText("You've already let Adaeze know you're on it.")).toBeVisible();
  await expect(member.getByRole("button", { name: "On it" })).toHaveCount(0);
});

test("an expired link (24 hours) and an unknown token get the same neutral page", async ({ browser }) => {
  const account: TestAccount = await signedUp("ack-expired-user", "Adaeze");

  // A request whose 24 hours are up: the server's clock has passed its
  // expiry, the way the Playwright clock seam passes time on her phone.
  const token = "a".repeat(64);
  const inserted = await account.client.from("support_requests").insert({
    id: randomUUID(),
    kind: "call-me",
    recipient_member_ids: [randomUUID()],
    location_attached: false,
    created_offline: false,
    token_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: new Date(Date.now() - 1_000).toISOString(),
    created_at: new Date(Date.now() - 25 * 3_600_000).toISOString(),
    request_text: "Please call me when you can.",
  });
  expect(inserted.error).toBeNull();

  const expired = await memberOpens(browser, `/on-it/${token}`);
  await expect(expired.getByRole("heading", { name: NEUTRAL_HEADING })).toBeVisible();
  const expiredText = await expired.locator("body").innerText();
  expect(expiredText).not.toContain("Adaeze");
  expect(expiredText).not.toContain("Please call me");
  await expect(expired.getByRole("button", { name: "On it" })).toHaveCount(0);

  for (const guess of ["f".repeat(64), "not-a-token", token.toUpperCase()]) {
    const page = await memberOpens(browser, `/on-it/${guess}`);
    await expect(page.getByRole("heading", { name: NEUTRAL_HEADING })).toBeVisible();
    // Word for word the expired page: a guess learns nothing about which
    // links ever existed.
    expect(await page.locator("body").innerText()).toBe(expiredText);
    await expect(page.getByRole("button", { name: "On it" })).toHaveCount(0);
  }
});

test("send to someone else re-composes the same request for another Circle Member, and never sends on its own", async ({ browser }) => {
  const account = await signedUp("ack-resend-user", "Chioma");
  const phone = await phoneSignedInAs(browser, account, 1);

  await phone.goto("/circle");
  await addCircleMember(phone, ADA);
  await addCircleMember(phone, BISI);
  await phone.goto("/comfort");

  const firstToken = await sendAndToken(phone, /Ada/);
  expect(await openedLinks(phone)).toHaveLength(1);

  // The recent-requests list (and its re-send) is on Home now (#61), not
  // in PIN-free Comfort Mode.
  await expect(phone.getByRole("button", { name: "Send to someone else" })).toHaveCount(0);
  await phone.goto("/");
  // The reload reset the e2e seam's opened-links list; count from here.
  const openedBeforeResend = (await openedLinks(phone)).length;
  await phone.getByRole("button", { name: "Send to someone else" }).click();
  await phone.getByRole("button", { name: "Send this request to Bisi" }).click();

  await expect.poll(() => openedLinks(phone)).toHaveLength(openedBeforeResend + 1);
  const second = (await openedLinks(phone)).at(-1);
  expect(second).toContain("https://wa.me/2348031234567?text=");
  const text = messageOf(second ?? "");
  expect(text).toContain("Please call me when you can.");
  const secondToken = tokenOf(second ?? "");
  expect(secondToken.length).toBeGreaterThan(0);
  expect(secondToken).not.toBe(firstToken);

  // Both attempts are hers to see: two requests, neither acknowledged yet.
  await expect(phone.getByText("Sent", { exact: true })).toHaveCount(2);
});
