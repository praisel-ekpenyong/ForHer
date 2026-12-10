import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createRecordingDispatch } from "../dispatch/dispatch.ts";
import { db } from "../store/db.ts";
import { loadSupportRequests, sendMedicalHelpRequest, sendSupportRequest, type SupportRequestRecord } from "../support-requests/supportRequests.ts";
import { syncSupportRequests, type ServerSupportRequest, type SupportRequestServer } from "./supportRequestSync.ts";

/**
 * Stands in for Supabase: one account's Support Requests, with the same
 * rules as supabase/migrations (…_support_requests.sql): pushing a record
 * that is already there changes nothing, and every newly accepted record
 * gets a new server time to pull by.
 */
function fakeServer(options: { now: () => Date; duringPush?: (() => Promise<void>) | undefined }) {
  const rows = new Map<string, ServerSupportRequest>();
  let tick = 0;
  let signedInAs: string | null = "ada";
  let online = true;

  const write = (record: SupportRequestRecord) => {
    if (rows.has(record.id)) return;
    tick += 1;
    rows.set(record.id, { ...record, syncedAt: `${options.now().toISOString()}#${String(tick).padStart(6, "0")}` });
  };

  const server: SupportRequestServer = {
    userId: () => Promise.resolve(signedInAs),
    push: async (records) => {
      if (!online) throw new Error("Failed to fetch");
      records.forEach(write);
      await options.duringPush?.();
    },
    pullSince: (cursor) => {
      if (!online) return Promise.reject(new Error("Failed to fetch"));
      return Promise.resolve([...rows.values()].filter((row) => cursor === null || row.syncedAt > cursor));
    },
  };

  return {
    server,
    rows,
    /** Another phone of hers writes straight to the server. */
    fromOtherPhone: write,
    goOffline: () => { online = false; },
    goOnline: () => { online = true; },
    signInAs: (userId: string | null) => { signedInAs = userId; },
  };
}

const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);

const offlineRecord: SupportRequestRecord = {
  id: "req-1",
  kind: "call-me",
  recipientMemberIds: ["mum"],
  locationAttached: false,
  createdOffline: true,
  tokenHash: null,
  expiresAt: null,
  createdAt: "2026-12-10T09:00:00.000Z",
};

const onlineRecord: SupportRequestRecord = {
  id: "req-2",
  kind: "bring-food",
  recipientMemberIds: ["ada"],
  locationAttached: true,
  createdOffline: false,
  tokenHash: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  expiresAt: "2026-12-11T10:00:00.000Z",
  createdAt: "2026-12-10T10:00:00.000Z",
};

/** Sends the offline record the way Comfort Mode would, queue and all. */
async function sendOffline(atTime: Date) {
  const { dispatch } = createRecordingDispatch();
  let ids = 0;
  await sendSupportRequest(
    {
      kind: "call-me",
      recipients: [{ id: "mum", name: "Mum", phone: "+2348031234567", channel: "sms", wording: {} }],
      attachLocation: false,
      position: null,
      online: false,
    },
    { dispatch, registrar: null, now: atTime, origin: "https://forher.example", copyText: () => Promise.resolve(), newId: () => `req-${++ids}` },
  );
}

describe("Support Request sync (ADR-0005; issue #11)", () => {
  let serverNow = at("12:00");
  const remote = (duringPush?: () => Promise<void>) => fakeServer({ now: () => serverNow, duringPush });

  beforeEach(async () => {
    serverNow = at("12:00");
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("a request sent offline syncs to the server once she is back online, and leaves the outbox", async () => {
    const { server, rows, goOffline, goOnline } = remote();
    goOffline();
    await sendOffline(at("09:00"));

    expect(await syncSupportRequests(server)).toBe("failed");
    expect(await db.supportRequestOutbox.toArray()).toHaveLength(1);

    goOnline();
    expect(await syncSupportRequests(server)).toBe("synced");

    expect(rows.get("req-1")).toMatchObject(offlineRecord);
    expect(await db.supportRequestOutbox.toArray()).toEqual([]);
    expect(await loadSupportRequests()).toEqual([offlineRecord]);
  });

  it("a request sent on her other phone arrives here, hash and all", async () => {
    const { server, fromOtherPhone } = remote();
    fromOtherPhone(onlineRecord);

    await syncSupportRequests(server);

    expect(await loadSupportRequests()).toEqual([onlineRecord]);
  });

  it("a Medical Help Request sent offline syncs as a medical-help record to every Circle Member once she is back online (issue #13)", async () => {
    const { server, rows } = remote();
    const { dispatch } = createRecordingDispatch();
    let ids = 0;
    const { record } = await sendMedicalHelpRequest(
      {
        recipients: [
          { id: "mum", name: "Mum", phone: "+2348031234567", channel: "sms", wording: {} },
          { id: "ada", name: "Ada", phone: "+2347037654321", channel: "whatsapp", wording: {} },
        ],
        attachLocation: true,
        position: { latitude: 9.155, longitude: 7.325 },
        online: false,
      },
      { dispatch, registrar: null, now: at("09:00"), origin: "https://forher.example", copyText: () => Promise.resolve(), newId: () => `req-${++ids}` },
    );

    expect(await syncSupportRequests(server)).toBe("synced");

    expect(rows.get("req-1")).toMatchObject({
      ...record,
      kind: "medical-help",
      recipientMemberIds: ["mum", "ada"],
      locationAttached: true,
      createdOffline: true,
    });
    expect(await db.supportRequestOutbox.toArray()).toEqual([]);
    expect(await loadSupportRequests()).toEqual([record]);
  });

  it("pushing the same queued request twice stores it once", async () => {
    const { server, rows } = remote();
    await sendOffline(at("09:00"));

    await syncSupportRequests(server);
    await db.supportRequestOutbox.put(offlineRecord);
    await syncSupportRequests(server);

    expect(rows.size).toBe(1);
  });

  it("keeps queued requests on this phone until she signs in, then pushes them", async () => {
    const { server, rows, signInAs } = remote();
    signInAs(null);
    await sendOffline(at("09:00"));

    expect(await syncSupportRequests(server)).toBe("signed-out");
    expect(await loadSupportRequests()).toEqual([offlineRecord]);

    signInAs("ada");
    expect(await syncSupportRequests(server)).toBe("synced");
    expect(rows.get("req-1")).toMatchObject(offlineRecord);
  });

  it("never shows one account's Support Requests to another account that signs in on this phone", async () => {
    const adas = remote();
    adas.fromOtherPhone(offlineRecord);
    await syncSupportRequests(adas.server);
    expect(await loadSupportRequests()).toEqual([offlineRecord]);

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncSupportRequests(bisis.server);

    expect(await loadSupportRequests()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("keeps one account's unsent requests out of the next account", async () => {
    const adas = remote();
    adas.goOffline();
    await sendOffline(at("09:00"));
    await syncSupportRequests(adas.server);

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncSupportRequests(bisis.server);

    expect(await loadSupportRequests()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("a request sent while a sync is under way is kept and pushed next time", async () => {
    const { server, rows } = remote(async () => {
      await db.transaction("rw", db.supportRequests, db.supportRequestOutbox, async () => {
        await db.supportRequests.put(onlineRecord);
        await db.supportRequestOutbox.put(onlineRecord);
      });
    });
    await sendOffline(at("09:00"));

    await syncSupportRequests(server);
    expect(rows.has("req-1")).toBe(true);
    expect(rows.has("req-2")).toBe(false);

    await syncSupportRequests(server);
    expect(rows.has("req-2")).toBe(true);
    expect(await db.supportRequestOutbox.toArray()).toEqual([]);
  });
});
