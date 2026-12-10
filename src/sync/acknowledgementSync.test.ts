import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { loadPendingEvents } from "../events/events.ts";
import { db } from "../store/db.ts";
import { loadAcknowledgements, type AcknowledgementRecord } from "../support-requests/acknowledgements.ts";
import {
  syncAcknowledgements,
  type AcknowledgementServer,
  type ServerAcknowledgement,
} from "./acknowledgementSync.ts";

/**
 * Stands in for Supabase: her Acknowledgements, with the same rules as
 * supabase/migrations (…_acknowledgements.sql): an Acknowledgement is made
 * on the server (never pushed from a phone) and gets a server time that
 * sync pulls by.
 */
function fakeServer(options: { now: () => Date }) {
  const rows = new Map<string, ServerAcknowledgement>();
  let tick = 0;
  let signedInAs: string | null = "ada";
  let online = true;

  const server: AcknowledgementServer = {
    userId: () => Promise.resolve(signedInAs),
    pullSince: (cursor) => {
      if (!online) return Promise.reject(new Error("Failed to fetch"));
      return Promise.resolve([...rows.values()].filter((row) => cursor === null || row.syncedAt > cursor));
    },
  };

  return {
    server,
    rows,
    /** A Circle Member taps "On it" on her own phone: the server records it. */
    acknowledged: (record: AcknowledgementRecord) => {
      tick += 1;
      rows.set(record.id, {
        ...record,
        syncedAt: `${options.now().toISOString()}#${String(tick).padStart(6, "0")}`,
      });
    },
    goOffline: () => { online = false; },
    goOnline: () => { online = true; },
    signInAs: (userId: string | null) => { signedInAs = userId; },
  };
}

const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);

const adas: AcknowledgementRecord = {
  id: "ack-1",
  requestId: "req-1",
  memberId: "ada",
  memberName: "Ada",
  acknowledgedAt: "2026-12-10T09:05:00.000Z",
};
const anonymous: AcknowledgementRecord = {
  id: "ack-2",
  requestId: "req-2",
  memberId: null,
  memberName: null,
  acknowledgedAt: "2026-12-10T09:06:00.000Z",
};

describe("Acknowledgement sync (issue #12)", () => {
  let serverNow = at("12:00");
  const remote = () => fakeServer({ now: () => serverNow });

  beforeEach(async () => {
    serverNow = at("12:00");
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("an Acknowledgement recorded on the server arrives here, and only once asked again does the cursor move past it", async () => {
    const { server, acknowledged } = remote();
    acknowledged(adas);

    expect(await syncAcknowledgements(server)).toBe("synced");
    expect(await loadAcknowledgements()).toEqual([adas]);

    // Nothing new on the server: still synced, still the same one copy.
    expect(await syncAcknowledgements(server)).toBe("synced");
    expect(await loadAcknowledgements()).toEqual([adas]);
  });

  it("acknowledgements made while she was away arrive together next time she is online", async () => {
    const { server, acknowledged, goOffline, goOnline } = remote();
    acknowledged(adas);
    await syncAcknowledgements(server);

    goOffline();
    acknowledged(anonymous);
    expect(await syncAcknowledgements(server)).toBe("failed");
    expect(await loadAcknowledgements()).toEqual([adas]);

    goOnline();
    expect(await syncAcknowledgements(server)).toBe("synced");
    expect(await loadAcknowledgements()).toEqual([anonymous, adas]);
  });

  it("keeps acknowledgements on this phone while signed out, and pulls them after sign-in", async () => {
    const { server, acknowledged, signInAs } = remote();
    acknowledged(adas);
    signInAs(null);
    await db.acknowledgements.put(adas);

    expect(await syncAcknowledgements(server)).toBe("signed-out");
    expect(await loadAcknowledgements()).toEqual([adas]);

    signInAs("ada");
    expect(await syncAcknowledgements(server)).toBe("synced");
    expect(await loadAcknowledgements()).toEqual([adas]);
  });

  it("queues acknowledgement-received once, when a new Acknowledgement arrives after the first sync — not for the backlog, and not twice", async () => {
    const { server, acknowledged } = remote();
    acknowledged(adas);

    // The first sync pulls what was already there before this phone synced:
    // no pilot event for the backlog.
    expect(await syncAcknowledgements(server)).toBe("synced");
    expect(await loadPendingEvents()).toEqual([]);

    acknowledged(anonymous);
    expect(await syncAcknowledgements(server)).toBe("synced");
    expect((await loadPendingEvents()).map((event) => [event.eventName, event.occurredAt])).toEqual([
      ["acknowledgement-received", anonymous.acknowledgedAt],
    ]);

    // Syncing again (the cursor overlap pulls the same row again) queues nothing new.
    expect(await syncAcknowledgements(server)).toBe("synced");
    expect(await loadPendingEvents()).toHaveLength(1);
  });

  it("queues acknowledgement-received for the first Acknowledgement ever, when an earlier sync already ran with none to pull", async () => {
    const { server, acknowledged } = remote();

    // Synced once, nothing to pull: the cursor stays null, but this phone
    // has synced before, so the next Acknowledgement is a new receipt.
    expect(await syncAcknowledgements(server)).toBe("synced");
    acknowledged(adas);
    expect(await syncAcknowledgements(server)).toBe("synced");
    expect((await loadPendingEvents()).map((event) => event.eventName)).toEqual(["acknowledgement-received"]);
  });

  it("never shows one account's Acknowledgements to another account that signs in on this phone, even when the first sync failed", async () => {
    const adasServer = remote();
    adasServer.acknowledged(adas);
    adasServer.goOffline();
    await db.acknowledgements.put(adas);
    // A failed first sync must still have claimed whose these are.
    expect(await syncAcknowledgements(adasServer.server)).toBe("failed");

    const bisisServer = remote();
    bisisServer.signInAs("bisi");
    expect(await syncAcknowledgements(bisisServer.server)).toBe("synced");
    expect(await loadAcknowledgements()).toEqual([]);
    expect(bisisServer.rows.size).toBe(0);
  });
});
