import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { addCircleMember } from "./support/circle.ts";
import { phoneSignedInAs } from "./support/signup.ts";
import { expectStoredSupportRequestKinds } from "./support/storage.ts";

// Sending a Support Request from Comfort Mode (issue #11), through Dispatch
// (ADR-0008): online she gets WhatsApp with an "On it" link and a server
// record holding only the token hash; offline she gets SMS, no link, and
// the record syncs when she is back.

/** Every link the app opened through Dispatch on this page, oldest first. */
function openedLinks(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => [...(window.__FORHER_E2E__?.opened ?? [])]);
}

/** The message inside an opened link. */
function messageOf(link: string): string {
  return decodeURIComponent(new URLSearchParams(link.split("?")[1]).get(link.startsWith("sms:") ? "body" : "text") ?? "");
}

const ADA = { name: "Ada", phone: "0703 765 4321", channel: "WhatsApp" } as const;

test("online, one tap on a Circle Member opens WhatsApp with the On it link and stores only its hash", async ({ browser }) => {
  const account = await signedUp("support-online", "Adaeze");
  const phone = await phoneSignedInAs(browser, account, 1);

  await phone.goto("/circle");
  await addCircleMember(phone, ADA);
  await phone.goto("/comfort");

  const before = Date.now();
  await phone.getByRole("button", { name: /Ada/ }).click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(1);
  const after = Date.now();

  const [link] = await openedLinks(phone);
  expect(link).toContain("https://wa.me/2347037654321?text=");
  const text = messageOf(link ?? "");
  expect(text).toContain("Please call me when you can.");
  const token = /\/on-it\/([0-9a-f]+)/.exec(text)?.[1] ?? "";
  expect(token.length).toBeGreaterThan(0);

  const stored = await account.client
    .from("support_requests")
    .select("kind, location_attached, created_offline, token_hash, expires_at")
    .single<{ kind: string; location_attached: boolean; created_offline: boolean; token_hash: string; expires_at: string }>();
  expect(stored.error).toBeNull();
  expect(stored.data?.kind).toBe("call-me");
  expect(stored.data?.created_offline).toBe(false);
  expect(stored.data?.location_attached).toBe(false);
  expect(stored.data?.token_hash).not.toBe(token);
  expect(stored.data?.token_hash).toBe(createHash("sha256").update(token).digest("hex"));
  const expires = Date.parse(stored.data?.expires_at ?? "");
  expect(expires).toBeGreaterThan(before + 23 * 3_600_000);
  expect(expires).toBeLessThan(after + 25 * 3_600_000);
});

test("offline, the same tap opens SMS with no link, and the request syncs once she is back online", async ({ browser }) => {
  const account = await signedUp("support-offline", "Bisi");
  const phone = await phoneSignedInAs(browser, account, 1);

  await phone.goto("/circle");
  await addCircleMember(phone, ADA);
  await phone.goto("/comfort");

  await phone.context().setOffline(true);
  await phone.getByRole("button", { name: /Ada/ }).click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(1);

  const [link] = await openedLinks(phone);
  expect(link).toContain("sms:+2347037654321?body=");
  expect(messageOf(link ?? "")).not.toContain("/on-it/");

  await phone.context().setOffline(false);
  await phone.reload();
  await expect
    .poll(
      async () => (await account.client.from("support_requests").select("kind, created_offline, token_hash").single()).data,
      { timeout: 15_000 },
    )
    .toMatchObject({ kind: "call-me", created_offline: true, token_hash: null });
});

test("attach my location adds the map link, the kind she uses most comes first next time, and setup chooses the kinds", async ({ page, context, seams }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 9.155, longitude: 7.325 }); // Kubwa
  await page.goto("/comfort/setup");
  await page.getByRole("button", { name: "Allow location" }).click();
  await expect(page.getByText("Location allowed")).toBeVisible();

  await page.goto("/circle");
  await addCircleMember(page, ADA);
  await page.goto("/comfort");

  await page.getByRole("switch", { name: "Attach my location" }).click();
  await page.getByRole("button", { name: "Bring food" }).click();
  await page.getByRole("button", { name: /Ada/ }).click();
  await expect.poll(() => seams.openedLinks()).toHaveLength(1);
  expect(messageOf((await seams.openedLinks())[0] ?? "")).toContain("https://www.google.com/maps/search/?api=1&query=9.155,7.325");

  // The kind she just used most is the one offered first (already chosen) next time.
  await page.reload();
  await expect(page.getByRole("button", { name: "Bring food" })).toHaveAttribute("aria-pressed", "true");

  // Setup decides which kinds appear at all.
  await page.goto("/comfort/setup");
  await page.getByLabel("Call me").uncheck();
  await page.getByLabel("Bring pads").uncheck();
  // Setup shows the change before it is saved: wait, or leaving the page can lose it.
  await expectStoredSupportRequestKinds(page, ["check-on-me", "bring-food"]);
  await page.goto("/comfort");

  await expect(page.getByRole("button", { name: "Call me" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bring pads" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bring food" })).toBeVisible();
});
