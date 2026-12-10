import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { addCircleMember } from "./support/circle.ts";
import { phoneSignedInAs } from "./support/signup.ts";

// The Medical Help Request (issue #13), through Dispatch (ADR-0008; stories
// 67-71): one tap opens ONE group SMS to every Circle Member with her map
// link attached by default, she can turn the location off, it goes out
// without data, and afterwards Comfort Mode offers live location on
// WhatsApp, 112 and the nearest hospitals. The record is a Support Request:
// registered on the server when online, queued and synced when offline.

/** Every link the app opened through Dispatch on this page, oldest first. */
function openedLinks(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => [...(window.__FORHER_E2E__?.opened ?? [])]);
}

/** The message inside an opened link. */
function messageOf(link: string): string {
  return decodeURIComponent(new URLSearchParams(link.split("?")[1]).get(link.startsWith("sms:") ? "body" : "text") ?? "");
}

const ADA = { name: "Ada", phone: "0703 765 4321", channel: "WhatsApp" } as const;
const MUM = { name: "Mum", phone: "0803 123 4567", channel: "SMS" } as const;
const KUBWA = { latitude: 9.155, longitude: 7.325 };

/** Her Medical Help Request controls in Comfort Mode, scoped to their section. */
const medicalHelp = (page: Page) => page.getByRole("region", { name: "Get medical help" });

/** The follow-up shown after a Medical Help Request goes out. */
const followUp = (page: Page) => page.getByRole("region", { name: "Share live location on WhatsApp" });

test("one tap opens one group SMS to every Circle Member with her map link, records the request, and shows the follow-up", async ({ browser }) => {
  const account = await signedUp("medical-online", "Adaeze");
  const phone = await phoneSignedInAs(browser, account, 1);

  await phone.context().grantPermissions(["geolocation"]);
  await phone.context().setGeolocation(KUBWA);
  await phone.goto("/comfort/setup");
  await phone.getByRole("button", { name: "Allow location" }).click();
  await expect(phone.getByText("Location allowed")).toBeVisible();

  await phone.goto("/circle");
  await addCircleMember(phone, ADA);
  await addCircleMember(phone, MUM);
  await phone.goto("/comfort");

  // Her location is attached by default for a Medical Help Request.
  await expect(medicalHelp(phone).getByRole("switch", { name: "Include my location" })).toHaveAttribute("aria-checked", "true");

  await medicalHelp(phone).getByRole("button", { name: "Get me medical help" }).click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(1);

  const [link] = await openedLinks(phone);
  expect(link).toContain("sms:+2347037654321,+2348031234567?body=");
  const text = messageOf(link ?? "");
  expect(text).toContain("I need medical help. Please call me or come now.");
  expect(text).toContain("https://www.google.com/maps/search/?api=1&query=9.155,7.325");
  const token = /\/on-it\/([0-9a-f]+)/.exec(text)?.[1] ?? "";
  expect(token.length).toBeGreaterThan(0);

  await expect
    .poll(
      async () => (await account.client.from("support_requests").select("kind, location_attached, created_offline, token_hash, recipient_member_ids").single()).data,
      { timeout: 15_000 },
    )
    .toMatchObject({ kind: "medical-help", location_attached: true, created_offline: false });

  const stored = await account.client
    .from("support_requests")
    .select("token_hash, recipient_member_ids")
    .single<{ token_hash: string; recipient_member_ids: string[] }>();
  expect(stored.data?.token_hash).toBe(createHash("sha256").update(token).digest("hex"));
  expect(stored.data?.recipient_member_ids).toHaveLength(2);

  // Afterwards: live location on WhatsApp with one Circle Member, 112, hospitals.
  await expect(followUp(phone).getByRole("heading", { name: "Share live location on WhatsApp" })).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Hospitals with 24-hour emergency care" })).toBeVisible();

  await followUp(phone).getByRole("button", { name: "Share live location on WhatsApp with Ada" }).click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(2);
  const whatsapp = (await openedLinks(phone))[1] ?? "";
  expect(whatsapp).toContain("https://wa.me/2347037654321?text=");
  expect(messageOf(whatsapp)).toContain("live location");

  await followUp(phone).getByRole("button", { name: "Call 112" }).click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(3);
  expect((await openedLinks(phone))[2]).toBe("tel:112");
});

test("with her location turned off, the group SMS carries no map link", async ({ page, context, seams }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation(KUBWA);
  await page.goto("/comfort/setup");
  await page.getByRole("button", { name: "Allow location" }).click();
  await expect(page.getByText("Location allowed")).toBeVisible();

  await page.goto("/circle");
  await addCircleMember(page, ADA);
  await page.goto("/comfort");

  await medicalHelp(page).getByRole("switch", { name: "Include my location" }).click();
  await expect(medicalHelp(page).getByRole("switch", { name: "Include my location" })).toHaveAttribute("aria-checked", "false");

  await medicalHelp(page).getByRole("button", { name: "Get me medical help" }).click();
  await expect.poll(() => seams.openedLinks()).toHaveLength(1);

  const [link] = await seams.openedLinks();
  expect(link).toContain("sms:+2347037654321?body=");
  expect(messageOf(link ?? "")).not.toContain("google.com/maps");
});

test("offline, the group SMS still goes out with her map link and no On it link, and the request syncs once she is back online", async ({ browser }) => {
  const account = await signedUp("medical-offline", "Bisi");
  const phone = await phoneSignedInAs(browser, account, 1);

  await phone.context().grantPermissions(["geolocation"]);
  await phone.context().setGeolocation(KUBWA);
  await phone.goto("/comfort/setup");
  await phone.getByRole("button", { name: "Allow location" }).click();
  await expect(phone.getByText("Location allowed")).toBeVisible();

  await phone.goto("/circle");
  await addCircleMember(phone, ADA);
  await addCircleMember(phone, MUM);
  await phone.goto("/comfort");

  await phone.context().setOffline(true);
  await medicalHelp(phone).getByRole("button", { name: "Get me medical help" }).click();
  await expect.poll(() => openedLinks(phone)).toHaveLength(1);

  const [link] = await openedLinks(phone);
  expect(link).toContain("sms:+2347037654321,+2348031234567?body=");
  const text = messageOf(link ?? "");
  expect(text).toContain("https://www.google.com/maps/search/?api=1&query=9.155,7.325");
  expect(text).not.toContain("/on-it/");

  await phone.context().setOffline(false);
  await phone.reload();
  await expect
    .poll(
      async () => (await account.client.from("support_requests").select("kind, location_attached, created_offline, token_hash").single()).data,
      { timeout: 15_000 },
    )
    .toMatchObject({ kind: "medical-help", location_attached: true, created_offline: true, token_hash: null });
});
