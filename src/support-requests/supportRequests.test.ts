import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createRecordingDispatch, type Dispatch } from "../dispatch/dispatch.ts";
import { loadPendingEvents } from "../events/events.ts";
import { db } from "../store/db.ts";
import type { SupportRequestRecipient } from "./composer.ts";
import {
  loadSupportRequests,
  sendMedicalHelpRequest,
  sendSupportRequest,
  supportRequestUses,
  type NewSupportRequest,
  type SupportRequestRegistrar,
} from "./supportRequests.ts";

const ada: SupportRequestRecipient = { id: "ada", name: "Ada", phone: "+2347037654321", channel: "whatsapp", wording: {} };
const mum: SupportRequestRecipient = { id: "mum", name: "Mum", phone: "+2348031234567", channel: "sms", wording: {} };

const now = new Date("2026-12-10T09:00:00.000Z");
/** SHA-256 of "abc" (the well-known test vector), hex-encoded. */
const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

function fakeRegistrar() {
  const registered: NewSupportRequest[] = [];
  const registrar: SupportRequestRegistrar = {
    register: (request) => {
      registered.push(request);
      return Promise.resolve({ token: "abc", expiresAt: "2026-12-11T09:00:00.000Z" });
    },
  };
  return { registrar, registered };
}

function sender(overrides: {
  dispatch?: Dispatch;
  registrar?: SupportRequestRegistrar | null;
  copyText?: (text: string) => Promise<void>;
} = {}) {
  const recording = createRecordingDispatch();
  const copied: string[] = [];
  let ids = 0;
  return {
    recording,
    copied,
    deps: {
      dispatch: overrides.dispatch ?? recording.dispatch,
      registrar: "registrar" in overrides ? (overrides.registrar ?? null) : fakeRegistrar().registrar,
      now,
      origin: "https://forher.example",
      copyText: overrides.copyText ?? ((text: string) => { copied.push(text); return Promise.resolve(); }),
      newId: () => `req-${++ids}`,
    },
  };
}

describe("sending a Support Request (issue #11)", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("online: registers on the server, stores only the token hash, and opens WhatsApp with the On it link", async () => {
    const { registrar, registered } = fakeRegistrar();
    const { recording, copied, deps } = sender({ registrar });

    await sendSupportRequest(
      { kind: "call-me", recipients: [ada], attachLocation: false, position: null, online: true },
      deps,
    );

    expect(registered).toEqual([{
      id: "req-1",
      kind: "call-me",
      recipientMemberIds: ["ada"],
      locationAttached: false,
      createdOffline: false,
      // The text as sent, so the Acknowledgement page can show it (issue #12).
      requestText: "Please call me when you can.",
      createdAt: "2026-12-10T09:00:00.000Z",
    }]);
    const text = "Please call me when you can.\nhttps://forher.example/on-it/abc";
    expect(recording.opened).toEqual([`https://wa.me/2347037654321?text=${encodeURIComponent(text)}`]);
    expect(copied).toEqual([text]);
    expect(await loadSupportRequests()).toEqual([{
      id: "req-1",
      kind: "call-me",
      recipientMemberIds: ["ada"],
      locationAttached: false,
      createdOffline: false,
      tokenHash: ABC_SHA256,
      expiresAt: "2026-12-11T09:00:00.000Z",
      createdAt: "2026-12-10T09:00:00.000Z",
    }]);
    expect(await db.supportRequestOutbox.toArray()).toEqual([]);
  });

  it("online: registers her own wording for that Circle Member as the request text", async () => {
    const { registrar, registered } = fakeRegistrar();
    const { deps } = sender({ registrar });
    const mumWithOwnWording: SupportRequestRecipient = {
      ...mum,
      wording: { "check-on-me": "Mum, please ring me when you can." },
    };

    await sendSupportRequest(
      { kind: "check-on-me", recipients: [mumWithOwnWording], attachLocation: false, position: null, online: true },
      deps,
    );

    expect(registered[0]?.requestText).toBe("Mum, please ring me when you can.");
  });

  it("online to an SMS Circle Member, with her location attached when she turned it on", async () => {
    const { recording, deps } = sender();

    await sendSupportRequest(
      { kind: "bring-food", recipients: [mum], attachLocation: true, position: { latitude: 9.0765, longitude: 7.3986 }, online: true },
      deps,
    );

    const [link] = recording.opened;
    expect(link).toContain("sms:+2348031234567?body=");
    const text = decodeURIComponent(link?.split("?body=")[1] ?? "");
    expect(text).toContain("https://www.google.com/maps/search/?api=1&query=9.0765,7.3986");
    expect((await loadSupportRequests())[0]?.locationAttached).toBe(true);
  });

  it("attach location turned on but no position known: no map link, and the record says so", async () => {
    const { recording, deps } = sender();

    await sendSupportRequest(
      { kind: "bring-food", recipients: [mum], attachLocation: true, position: null, online: true },
      deps,
    );

    expect(recording.opened[0]).not.toContain("google.com");
    expect((await loadSupportRequests())[0]?.locationAttached).toBe(false);
  });

  it("offline: forces SMS, carries no On it link, and queues the record for sync", async () => {
    const { registrar, registered } = fakeRegistrar();
    const { recording, deps } = sender({ registrar });

    await sendSupportRequest(
      { kind: "check-on-me", recipients: [ada], attachLocation: false, position: null, online: false },
      deps,
    );

    expect(registered).toEqual([]);
    expect(recording.opened).toEqual([
      `sms:+2347037654321?body=${encodeURIComponent("I'm not feeling well. Could you check on me?")}`,
    ]);
    const records = await loadSupportRequests();
    expect(records).toEqual([{
      id: "req-1",
      kind: "check-on-me",
      recipientMemberIds: ["ada"],
      locationAttached: false,
      createdOffline: true,
      tokenHash: null,
      expiresAt: null,
      createdAt: "2026-12-10T09:00:00.000Z",
    }]);
    expect(await db.supportRequestOutbox.toArray()).toEqual(records);
  });

  it("when the server cannot be reached while online, she still gets SMS and the record is queued", async () => {
    const unreachable: SupportRequestRegistrar = { register: () => Promise.reject(new Error("Failed to fetch")) };
    const { recording, deps } = sender({ registrar: unreachable });

    await sendSupportRequest(
      { kind: "call-me", recipients: [ada], attachLocation: false, position: null, online: true },
      deps,
    );

    expect(recording.opened[0]).toContain("sms:+2347037654321?body=");
    expect(recording.opened[0]).not.toContain("/on-it/");
    expect(await db.supportRequestOutbox.toArray()).toHaveLength(1);
    expect((await loadSupportRequests())[0]?.createdOffline).toBe(true);
  });

  it("a clipboard that refuses the backup copy does not stop the message leaving", async () => {
    const { recording, deps } = sender({ copyText: () => Promise.reject(new Error("denied")) });

    await sendSupportRequest(
      { kind: "call-me", recipients: [mum], attachLocation: false, position: null, online: false },
      deps,
    );

    expect(recording.opened).toHaveLength(1);
  });

  it("the record is kept on this phone even if leaving the app fails", async () => {
    const failing: Dispatch = { open: () => { throw new Error("left the app"); } };
    const { deps } = sender({ dispatch: failing });

    await expect(sendSupportRequest(
      { kind: "call-me", recipients: [mum], attachLocation: false, position: null, online: false },
      deps,
    )).rejects.toThrow("left the app");
    expect(await loadSupportRequests()).toHaveLength(1);
  });

  it("refuses to send to no one, and stores nothing", async () => {
    const { registrar, registered } = fakeRegistrar();
    const { recording, deps } = sender({ registrar });

    await expect(sendSupportRequest(
      { kind: "call-me", recipients: [], attachLocation: false, position: null, online: true },
      deps,
    )).rejects.toThrow(/someone to send it to/);

    expect(registered).toEqual([]);
    expect(recording.opened).toEqual([]);
    expect(await loadSupportRequests()).toEqual([]);
    expect(await db.supportRequestOutbox.toArray()).toEqual([]);
    expect(await loadPendingEvents()).toEqual([]);
  });

  it("counts how often each kind has been used, most used first by the caller", async () => {
    const { deps } = sender();
    const offline = { attachLocation: false, position: null, online: false } as const;

    await sendSupportRequest({ kind: "bring-food", recipients: [mum], ...offline }, deps);
    await sendSupportRequest({ kind: "call-me", recipients: [mum], ...offline }, deps);
    await sendSupportRequest({ kind: "bring-food", recipients: [mum], ...offline }, deps);

    expect(supportRequestUses(await loadSupportRequests())).toEqual(new Map([
      ["bring-food", 2],
      ["call-me", 1],
    ]));
  });

  it("queues a pilot event carrying only the kind (issue #20), online or offline", async () => {
    const { deps } = sender();

    await sendSupportRequest(
      { kind: "check-on-me", recipients: [ada], attachLocation: false, position: null, online: true },
      deps,
    );
    await sendSupportRequest(
      { kind: "bring-pads", recipients: [ada], attachLocation: false, position: null, online: false },
      deps,
    );

    // Both happened at the same `now`, so their relative order is not pinned.
    expect((await loadPendingEvents()).map((event) => event.eventName).sort()).toEqual([
      "support-request-sent:bring-pads",
      "support-request-sent:check-on-me",
    ]);
  });
});

describe("sending a Medical Help Request (issue #13)", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  const here = { latitude: 9.0765, longitude: 7.3986 };

  it("online: registers one medical-help record for every Circle Member, stores only the token hash, and opens one group SMS with her map link and the On it link", async () => {
    const { registrar, registered } = fakeRegistrar();
    const { recording, copied, deps } = sender({ registrar });

    const { record, composed } = await sendMedicalHelpRequest(
      { recipients: [ada, mum], attachLocation: true, position: here, online: true },
      deps,
    );

    expect(registered).toEqual([{
      id: "req-1",
      kind: "medical-help",
      recipientMemberIds: ["ada", "mum"],
      locationAttached: true,
      createdOffline: false,
      requestText: "I need medical help. Please call me or come now.",
      createdAt: "2026-12-10T09:00:00.000Z",
    }]);
    const text = "I need medical help. Please call me or come now.\n"
      + "https://www.google.com/maps/search/?api=1&query=9.0765,7.3986\n"
      + "https://forher.example/on-it/abc";
    expect(composed.text).toBe(text);
    expect(recording.opened).toEqual([`sms:+2347037654321,+2348031234567?body=${encodeURIComponent(text)}`]);
    expect(copied).toEqual([text]);
    expect(record).toEqual({
      id: "req-1",
      kind: "medical-help",
      recipientMemberIds: ["ada", "mum"],
      locationAttached: true,
      createdOffline: false,
      tokenHash: ABC_SHA256,
      expiresAt: "2026-12-11T09:00:00.000Z",
      createdAt: "2026-12-10T09:00:00.000Z",
    });
    expect(await loadSupportRequests()).toEqual([record]);
    expect(await db.supportRequestOutbox.toArray()).toEqual([]);
  });

  it("location turned off: no map link leaves, and the record says her location was not attached, even though where she is is known", async () => {
    const { recording, deps } = sender();

    const { record } = await sendMedicalHelpRequest(
      { recipients: [ada, mum], attachLocation: false, position: here, online: true },
      deps,
    );

    expect(recording.opened).toHaveLength(1);
    expect(recording.opened[0]).not.toContain("google.com/maps");
    expect(record.locationAttached).toBe(false);
  });

  it("attach location turned on but no position known: no map link, and the record says so", async () => {
    const { recording, deps } = sender();

    const { record } = await sendMedicalHelpRequest(
      { recipients: [ada], attachLocation: true, position: null, online: true },
      deps,
    );

    expect(recording.opened[0]).not.toContain("google.com");
    expect(record.locationAttached).toBe(false);
  });

  it("offline: one group SMS still leaves with her map link and no On it link, and the record queues for sync when she is back online", async () => {
    const { registrar, registered } = fakeRegistrar();
    const { recording, deps } = sender({ registrar });

    const { record } = await sendMedicalHelpRequest(
      { recipients: [ada, mum], attachLocation: true, position: here, online: false },
      deps,
    );

    expect(registered).toEqual([]);
    expect(recording.opened).toEqual([
      `sms:+2347037654321,+2348031234567?body=${encodeURIComponent(
        "I need medical help. Please call me or come now.\nhttps://www.google.com/maps/search/?api=1&query=9.0765,7.3986",
      )}`,
    ]);
    expect(record).toMatchObject({ kind: "medical-help", createdOffline: true, tokenHash: null, expiresAt: null });
    expect(await db.supportRequestOutbox.toArray()).toEqual([record]);
  });

  it("when the server cannot be reached while online, she still gets the one group SMS and the record is queued", async () => {
    const unreachable: SupportRequestRegistrar = { register: () => Promise.reject(new Error("Failed to fetch")) };
    const { recording, deps } = sender({ registrar: unreachable });

    const { record } = await sendMedicalHelpRequest(
      { recipients: [ada, mum], attachLocation: true, position: here, online: true },
      deps,
    );

    expect(recording.opened).toHaveLength(1);
    expect(recording.opened[0]).toContain("sms:+2347037654321,+2348031234567?body=");
    expect(recording.opened[0]).not.toContain("/on-it/");
    expect(record.createdOffline).toBe(true);
    expect(await db.supportRequestOutbox.toArray()).toEqual([record]);
  });

  it("refuses to send to an empty Support Circle, and stores nothing", async () => {
    const { registrar, registered } = fakeRegistrar();
    const { recording, deps } = sender({ registrar });

    await expect(sendMedicalHelpRequest(
      { recipients: [], attachLocation: true, position: here, online: true },
      deps,
    )).rejects.toThrow(/someone to send it to/);

    expect(registered).toEqual([]);
    expect(recording.opened).toEqual([]);
    expect(await loadSupportRequests()).toEqual([]);
    expect(await db.supportRequestOutbox.toArray()).toEqual([]);
    expect(await loadPendingEvents()).toEqual([]);
  });

  it("queues a pilot event carrying only its kind (issue #20)", async () => {
    const { deps } = sender();
    const here = { latitude: 9.0765, longitude: 7.3986 };

    await sendMedicalHelpRequest(
      { recipients: [ada, mum], attachLocation: true, position: here, online: false },
      deps,
    );

    expect((await loadPendingEvents()).map((event) => event.eventName)).toEqual(["support-request-sent:medical-help"]);
  });
});
