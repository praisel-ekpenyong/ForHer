import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { loadPendingEvents, recordEvent } from "../events/events.ts";
import { db } from "../store/db.ts";
import { syncEvents, type EventServer } from "./eventSync.ts";

/**
 * Stands in for Supabase: events pushed from this phone, keyed by the id the
 * phone made — pushing the same event again changes nothing, like the real
 * `events` table's primary key (…_pilot_events.sql).
 */
function fakeServer() {
  const rows = new Map<string, { id: string; eventName: string; occurredAt: string }>();
  let signedInAs: string | null = "ada";
  let online = true;

  const server: EventServer = {
    userId: () => Promise.resolve(signedInAs),
    push: (events) => {
      if (!online) return Promise.reject(new Error("Failed to fetch"));
      for (const event of events) rows.set(event.id, { ...event });
      return Promise.resolve();
    },
  };

  return {
    server,
    rows,
    goOffline: () => { online = false; },
    goOnline: () => { online = true; },
    signInAs: (userId: string | null) => { signedInAs = userId; },
  };
}

const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);

describe("Pilot event sync (issue #20)", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("pushes queued events to the server and clears them from this phone", async () => {
    const remote = fakeServer();
    await recordEvent("circle-member-added", at("09:00"));
    await recordEvent("comfort-mode-opened", at("09:01"));

    expect(await syncEvents(remote.server)).toBe("synced");
    expect([...remote.rows.values()].map((row) => row.eventName).sort()).toEqual([
      "circle-member-added",
      "comfort-mode-opened",
    ]);
    expect(await loadPendingEvents()).toEqual([]);
  });

  it("keeps events queued while offline, and pushes them once she is back", async () => {
    const remote = fakeServer();
    await recordEvent("period-prep-opened", at("09:00"));
    remote.goOffline();

    expect(await syncEvents(remote.server)).toBe("failed");
    expect(await loadPendingEvents()).toHaveLength(1);
    expect(remote.rows.size).toBe(0);

    remote.goOnline();
    expect(await syncEvents(remote.server)).toBe("synced");
    expect(remote.rows.size).toBe(1);
    expect(await loadPendingEvents()).toEqual([]);
  });

  it("keeps events queued while signed out, and pushes them after sign-in", async () => {
    const remote = fakeServer();
    await recordEvent("comfort-mode-opened", at("09:00"));
    remote.signInAs(null);

    expect(await syncEvents(remote.server)).toBe("signed-out");
    expect(await loadPendingEvents()).toHaveLength(1);

    remote.signInAs("ada");
    expect(await syncEvents(remote.server)).toBe("synced");
    expect(remote.rows.size).toBe(1);
  });

  it("never pushes one account's queued events into another account that signs in on this phone, even when the first sync failed", async () => {
    const adas = fakeServer();
    await recordEvent("onboarding-completed", at("09:00"));
    adas.goOffline();
    // A failed first sync must still have claimed whose queue this is.
    expect(await syncEvents(adas.server)).toBe("failed");

    const bisis = fakeServer();
    bisis.signInAs("bisi");
    expect(await syncEvents(bisis.server)).toBe("synced");
    expect(bisis.rows.size).toBe(0);
    expect(await loadPendingEvents()).toEqual([]);
  });

  it("pushing the same event twice (a retry after the push landed but clearing failed) is one server row", async () => {
    const remote = fakeServer();
    await recordEvent("plus-interest-tapped", at("09:00"));
    const [event] = await loadPendingEvents();
    if (!event) throw new Error("expected a queued event");

    expect(await syncEvents(remote.server)).toBe("synced");
    // She is somehow queued again with the same id: the server keeps one row.
    await db.eventOutbox.put(event);
    expect(await syncEvents(remote.server)).toBe("synced");
    expect(remote.rows.size).toBe(1);
  });
});
