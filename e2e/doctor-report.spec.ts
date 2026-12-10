import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { signedUp } from "./support/accounts.ts";
import { phoneSignedInAs } from "./support/signup.ts";

// The Doctor Report and raw data export (issue #17): a PDF made on the phone
// from her Logs for a range she picks — offline, shared or downloaded — and
// a JSON export of all her data and nothing of anyone else's. The generated
// files themselves are read back and checked, byte for byte / key for key.

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const dayButton = (page: Page, date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return page.getByRole("button", { name: new RegExp(`, ${day} ${MONTHS[(month ?? 1) - 1]} ${year}`) });
};

const groupButton = (page: Page, group: string, name: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name, exact: true });

/** Logs days through the calendar UI, as she would: an October day with pain only. */
async function seedLogsThroughCalendar(page: Page): Promise<void> {
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Your daily Log" })).toBeVisible();

  // Outside the report range she will pick (2026-11-01 to 2026-12-10).
  await page.getByRole("button", { name: "Previous month" }).click();
  await page.getByRole("button", { name: "Previous month" }).click();
  await dayButton(page, "2026-10-30").click();
  await groupButton(page, "Pain, 0 to 10", "9").click();
  await page.getByLabel("Notes").fill("MARKER-OUT-OF-RANGE clinic queue.");
  await page.getByRole("button", { name: "Save notes" }).click();

  // A period in November: cycle starting 2026-11-12.
  await page.getByRole("button", { name: "Next month" }).click();
  await dayButton(page, "2026-11-12").click();
  await groupButton(page, "Flow", "Medium").click();
  await dayButton(page, "2026-11-13").click();
  await groupButton(page, "Flow", "Light").click();

  // Her next period in December, fully logged, starting 2026-12-08 (26 days on).
  await page.getByRole("button", { name: "Next month" }).click();
  await dayButton(page, "2026-12-08").click();
  await groupButton(page, "Flow", "Medium").click();
  await groupButton(page, "Pain, 0 to 10", "7").click();
  await groupButton(page, "Where it hurts", "Lower belly").click();
  await groupButton(page, "Symptoms", "Headache").click();
  await page.getByLabel("New symptom name").fill("Zobo days");
  await page.getByRole("button", { name: "Add symptom" }).click();
  await groupButton(page, "Symptoms", "Zobo days").click();
  await groupButton(page, "Mood", "Low").click();
  await groupButton(page, "Took pain relief", "Yes").click();
  await page.getByLabel("Notes").fill("MARKER-IN-RANGE stayed home and rested.");
  await page.getByRole("button", { name: "Save notes" }).click();
  await dayButton(page, "2026-12-09").click();
  await groupButton(page, "Flow", "Light").click();
  // The flow tap saves fire-and-forget (PeriodCalendar chooseFlow); the
  // button only shows pressed once that save has landed in Dexie and the
  // live query re-renders. Waiting for it makes this last seeded day
  // durable before the test navigates away — without it, the reload to
  // /account could abort the pending put and 2026-12-09 silently vanished
  // from the report (#61).
  await expect(groupButton(page, "Flow", "Light")).toHaveAttribute("aria-pressed", "true");
}

/** Puts records straight into this phone's database, as sync or another screen would leave them. */
async function seedLocalRecords(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open("forher");
      opening.onerror = () => { reject(new Error("open failed")); };
      opening.onsuccess = () => { resolve(opening.result); };
    });
    const put = (store: string, value: unknown) =>
      new Promise<void>((resolve, reject) => {
        const request = database.transaction(store, "readwrite").objectStore(store).put(value);
        request.onerror = () => { reject(new Error(`put ${store} failed`)); };
        request.onsuccess = () => { resolve(); };
      });
    await put("circleMembers", {
      id: "e2e-member-1",
      name: "Marker Member",
      phone: "+2348031234567",
      channel: "whatsapp",
      wording: {},
      headsUp: false,
      updatedAt: "2026-12-01T09:00:00.000Z",
    });
    await put("preferences", { key: "liked-meals", value: { ids: ["pepper-soup"] } });
    await put("supportRequests", {
      id: "e2e-request-1",
      kind: "call-me",
      recipientMemberIds: ["e2e-member-1"],
      locationAttached: false,
      createdOffline: false,
      tokenHash: "e2e-secret-token-hash-marker",
      expiresAt: "2026-12-11T09:00:00.000Z",
      createdAt: "2026-12-10T09:00:00.000Z",
    });
    await put("acknowledgements", {
      id: "e2e-ack-1",
      requestId: "e2e-request-1",
      memberId: "e2e-member-1",
      memberName: "Marker Member",
      acknowledgedAt: "2026-12-10T09:05:00.000Z",
    });
    database.close();
  });
}

test("she generates a Doctor Report PDF offline for her chosen range, and it says what she logged", async ({ browser }, testInfo) => {
  const adaeze = await signedUp("doctor-report", "Adaeze");
  const phone = await phoneSignedInAs(browser, adaeze, 1);
  // The controllable clock is a seam on the fixture's page; this phone is a
  // fresh context, so set the same moment before its first navigation.
  await phone.addInitScript(() => {
    window.__FORHER_E2E__ = { ...window.__FORHER_E2E__, now: "2026-12-10T09:00:00.000Z" };
  });
  await seedLogsThroughCalendar(phone);

  await phone.goto("/account");
  await expect(phone.getByRole("heading", { name: "Doctor Report" })).toBeVisible();
  await phone.getByLabel("From").fill("2026-11-01");
  await phone.getByLabel("To").fill("2026-12-10");

  // Offline from here: the report is made on this phone from her Logs.
  await phone.context().setOffline(true);
  const downloadPromise = phone.waitForEvent("download");
  await phone.getByRole("button", { name: "Share or save Doctor Report (PDF)" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("forher-doctor-report-2026-11-01-to-2026-12-10.pdf");
  const filePath = testInfo.outputPath("doctor-report.pdf");
  await download.saveAs(filePath);
  await expect(phone.getByText("Saved on this phone.")).toBeVisible();

  // The file itself, read back: an uncompressed PDF a viewer can open.
  const bytes = await readFile(filePath);
  const text = [...bytes].map((byte) => String.fromCharCode(byte)).join("");
  expect(text.startsWith("%PDF-")).toBe(true);
  expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
  expect(text).toContain("ForHer Doctor Report");
  expect(text).toContain("Name: Adaeze");
  expect(text).toContain("Report period: 2026-11-01 to 2026-12-10");
  expect(text).toContain("2026-11-12: 26 days");
  expect(text).toContain("2026-11-12, 2026-11-13, 2026-12-08, 2026-12-09");
  expect(text).toContain("Flow: Medium");
  expect(text).toContain("Pain: 7/10");
  expect(text).toContain("Where it hurts: Lower belly");
  expect(text).toContain("Symptoms: Headache, Zobo days");
  // Out of the PDF's scope (#17): mood, pain relief and free-text notes
  // stay out even though she logged them that day (the JSON export below
  // still carries them).
  expect(text).not.toContain("Mood: Low");
  expect(text).not.toContain("Pain relief:");
  expect(text).not.toContain("MARKER-IN-RANGE");
  // Nothing from outside the range she picked.
  expect(text).not.toContain("MARKER-OUT-OF-RANGE");
});

test("her raw JSON export holds all her data, no hashes, and nothing of another User's", async ({ browser }, testInfo) => {
  const adaeze = await signedUp("doctor-report-json", "Adaeze");
  const other = await signedUp("doctor-report-other", "OtherMarkerName");
  // Another User's Log, on the server, that must never appear in her file.
  const { error: insertError } = await other.client.from("logs").insert({
    id: crypto.randomUUID(),
    date: "2026-11-02",
    flow: "heavy",
    notes: "OTHER-USER-LOG-MARKER",
    removed: false,
    updated_at: new Date().toISOString(),
  });
  expect(insertError).toBeNull();

  const phone = await phoneSignedInAs(browser, adaeze, 1);
  await phone.addInitScript(() => {
    window.__FORHER_E2E__ = { ...window.__FORHER_E2E__, now: "2026-12-10T09:00:00.000Z" };
  });
  await seedLogsThroughCalendar(phone);
  await seedLocalRecords(phone);

  await phone.goto("/account");
  await expect(phone.getByRole("heading", { name: "Doctor Report" })).toBeVisible();
  const downloadPromise = phone.waitForEvent("download");
  await phone.getByRole("button", { name: "Export all my data (JSON)" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("forher-data-2026-12-10.json");
  const filePath = testInfo.outputPath("forher-data.json");
  await download.saveAs(filePath);
  await expect(phone.getByText("Your data file is saved on this phone.")).toBeVisible();

  const text = await readFile(filePath, "utf8");
  const exported = JSON.parse(text) as Record<string, unknown>;

  // Hers: profile and cycle answers, Logs (every date — this export is not
  // range-bound), custom symptoms, preferences, her Support Circle,
  // Support Requests without their token hash, and Acknowledgements.
  expect(exported.profile).toMatchObject({ displayName: "Adaeze" });
  const logs = exported.logs as Array<Record<string, unknown>>;
  expect(logs.map((log) => log.date)).toContain("2026-12-08");
  expect(logs).toContainEqual(expect.objectContaining({ date: "2026-10-30", painScore: 9, notes: "MARKER-OUT-OF-RANGE clinic queue." }));
  expect(logs).toContainEqual(
    expect.objectContaining({ date: "2026-12-08", flow: "medium", painScore: 7, painReliefTaken: true }),
  );
  expect(exported.customSymptoms).toContainEqual(expect.objectContaining({ name: "Zobo days" }));
  expect(exported.preferences).toMatchObject({ likedMeals: ["pepper-soup"] });
  expect(exported.circleMembers).toContainEqual(expect.objectContaining({ id: "e2e-member-1", name: "Marker Member" }));
  expect(exported.supportRequests).toEqual([
    expect.objectContaining({ id: "e2e-request-1", kind: "call-me", recipientMemberIds: ["e2e-member-1"] }),
  ]);
  expect(exported.acknowledgements).toContainEqual(expect.objectContaining({ id: "e2e-ack-1", memberName: "Marker Member" }));

  // No secrets, and nothing of anyone else's.
  expect(text).not.toContain("e2e-secret-token-hash-marker");
  expect(text).not.toContain("tokenHash");
  expect(text).not.toContain("OTHER-USER-LOG-MARKER");
  expect(text).not.toContain("OtherMarkerName");
  expect(text).not.toContain(other.userId);
});

test("where the phone can share files, the Doctor Report goes to the share sheet", async ({ browser }) => {
  const adaeze = await signedUp("doctor-report-share", "Adaeze");
  const phone = await phoneSignedInAs(browser, adaeze, 1);
  await phone.addInitScript(() => {
    window.__FORHER_E2E__ = { ...window.__FORHER_E2E__, now: "2026-12-10T09:00:00.000Z" };
    const shared = window as unknown as { __forherShared?: unknown; __forherShareError?: string };
    try {
      Object.defineProperty(window.navigator, "share", {
        configurable: true,
        // eslint-disable-next-line @typescript-eslint/require-await -- a share sheet that just records the file
        value: async (data: { title?: string; files?: File[] }) => {
          shared.__forherShared = {
            title: data.title,
            files: (data.files ?? []).map((file) => ({ name: file.name, type: file.type, size: file.size })),
          };
        },
      });
      Object.defineProperty(window.navigator, "canShare", {
        configurable: true,
        value: (data: { files?: File[] }) => Boolean(data.files && data.files.length > 0),
      });
    } catch (error) {
      shared.__forherShareError = String(error);
    }
  });
  await seedLogsThroughCalendar(phone);

  await phone.goto("/account");
  await expect(phone.getByRole("heading", { name: "Doctor Report" })).toBeVisible();
  await phone.getByLabel("From").fill("2026-11-01");
  await phone.getByLabel("To").fill("2026-12-10");
  await phone.getByRole("button", { name: "Share or save Doctor Report (PDF)" }).click();

  await expect(phone.getByText("Shared.")).toBeVisible();
  const shared = await phone.evaluate(() => {
    const recorded = window as unknown as { __forherShared?: unknown; __forherShareError?: string };
    return recorded.__forherShared ?? recorded.__forherShareError ?? null;
  });
  expect(shared).toMatchObject({
    files: [expect.objectContaining({ name: "forher-doctor-report-2026-11-01-to-2026-12-10.pdf", type: "application/pdf" })],
  });
  const file = (shared as { files: Array<{ size: number }> }).files[0];
  expect(file?.size).toBeGreaterThan(0);
});
