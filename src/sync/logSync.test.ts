import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  EMPTY_LOG_DETAILS,
  loadLogForDate,
  loadLogs,
  removeFlowForDate,
  removeLogForDate,
  saveLogForDate,
  setFlowForDate,
  type LogDetails,
} from "../logs/logs.ts";
import { db } from "../store/db.ts";
import { syncLogs, type LogServer, type PushedLog, type ServerLog } from "./logSync.ts";

/**
 * Stands in for Supabase: one account's Logs, with the same rules as
 * supabase/migrations (…_logs.sql): one row per day, an older edit never
 * overwrites a newer one, an edit time ahead of the server's clock counts as
 * now, a removed flow keeps no flow, and every accepted write gets a new
 * server time to pull by.
 */
function fakeServer(options: { now: () => Date; duringPush?: (() => Promise<void>) | undefined }) {
  const rows = new Map<string, ServerLog>();
  let tick = 0;
  let signedInAs: string | null = "ada";
  let online = true;

  const write = (log: PushedLog) => {
    const now = options.now().toISOString();
    const updatedAt = log.updatedAt > now ? now : log.updatedAt;
    const current = rows.get(log.date);
    if (current && current.updatedAt >= updatedAt) return;
    tick += 1;
    rows.set(log.date, { ...log, updatedAt, syncedAt: `${now}#${String(tick).padStart(6, "0")}` });
  };

  const server: LogServer = {
    userId: () => Promise.resolve(signedInAs),
    push: async (logs) => {
      if (!online) throw new Error("Failed to fetch");
      logs.forEach(write);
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
const today = "2026-12-10";
const day = "2026-12-09";

describe("Log sync (ADR-0005)", () => {
  let serverNow = at("12:00");
  const remote = (duringPush?: () => Promise<void>) => fakeServer({ now: () => serverNow, duringPush });

  beforeEach(async () => {
    serverNow = at("12:00");
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("a period day she logs on this phone reaches the server", async () => {
    const { server, rows } = remote();

    await setFlowForDate(day, "heavy", at("09:00"), today);
    await syncLogs(server);

    expect(rows.get(day)).toMatchObject({ date: day, flow: "heavy" });
  });

  it("a period day she logged on her other phone arrives here", async () => {
    const { server, fromOtherPhone } = remote();
    fromOtherPhone({ id: "log-1", date: day, ...EMPTY_LOG_DETAILS, flow: "light", updatedAt: at("10:00").toISOString() });

    await syncLogs(server);

    expect(await loadLogs()).toMatchObject([{ id: "log-1", date: day, flow: "light", updatedAt: at("10:00").toISOString() }]);
  });

  it("the same day logged on her other phone leaves one Log for that day here", async () => {
    const { server, fromOtherPhone } = remote();
    await setFlowForDate(day, "light", at("09:00"), today);
    await syncLogs(server);
    fromOtherPhone({ id: "log-other", date: day, ...EMPTY_LOG_DETAILS, flow: "medium", updatedAt: at("10:00").toISOString() });

    await syncLogs(server);

    expect(await loadLogs()).toMatchObject([
      { id: "log-other", date: day, flow: "medium", updatedAt: at("10:00").toISOString() },
    ]);
  });

  it("removing a day's flow removes it from the server too", async () => {
    const { server, rows } = remote();
    await setFlowForDate(day, "heavy", at("09:00"), today);
    await syncLogs(server);

    await removeFlowForDate(day, at("09:30"));
    await syncLogs(server);

    expect(await loadLogs()).toEqual([]);
    expect(rows.get(day)?.flow).toBeNull();
  });

  it("a flow removed on her other phone disappears here", async () => {
    const { server, fromOtherPhone } = remote();
    await setFlowForDate(day, "heavy", at("09:00"), today);
    await syncLogs(server);
    const stored = await loadLogForDate(day);

    fromOtherPhone({ id: stored?.id ?? "log-1", date: day, ...EMPTY_LOG_DETAILS, flow: null, updatedAt: at("10:00").toISOString() });
    await syncLogs(server);

    expect(await loadLogs()).toEqual([]);
  });

  it("the most recent edit wins, whichever phone made it", async () => {
    const { server, rows, fromOtherPhone } = remote();
    await setFlowForDate(day, "light", at("09:00"), today);
    await syncLogs(server);
    await setFlowForDate(day, "heavy", at("09:10"), today);
    const stored = await loadLogForDate(day);
    fromOtherPhone({ id: stored?.id ?? "log-1", date: day, ...EMPTY_LOG_DETAILS, flow: "medium", updatedAt: at("10:00").toISOString() });

    await syncLogs(server);

    expect(await loadLogForDate(day)).toMatchObject({ flow: "medium" });
    expect(rows.get(day)?.flow).toBe("medium");
  });

  it("changes made offline wait and sync once she is back online", async () => {
    const { server, rows, goOffline, goOnline } = remote();
    goOffline();
    await setFlowForDate(day, "very-heavy", at("09:00"), today);

    expect(await syncLogs(server)).toBe("failed");
    expect(await loadLogForDate(day)).toMatchObject({ flow: "very-heavy" });
    goOnline();
    expect(await syncLogs(server)).toBe("synced");

    expect(rows.get(day)?.flow).toBe("very-heavy");
  });

  it("keeps her Logs on this phone until she signs in, then pushes them", async () => {
    const { server, rows, signInAs } = remote();
    signInAs(null);
    await setFlowForDate(day, "medium", at("09:00"), today);

    expect(await syncLogs(server)).toBe("signed-out");
    expect(await loadLogForDate(day)).toMatchObject({ flow: "medium" });
    signInAs("ada");
    await syncLogs(server);

    expect(rows.get(day)?.flow).toBe("medium");
  });

  it("never shows one account's Logs to another account that signs in on this phone", async () => {
    const adas = remote();
    await setFlowForDate(day, "heavy", at("09:00"), today);
    await syncLogs(adas.server);

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncLogs(bisis.server);

    expect(await loadLogs()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("keeps one account's unsent Logs out of the next account, when none of them ever reached the server", async () => {
    const adas = remote();
    adas.goOffline();
    await setFlowForDate(day, "heavy", at("09:00"), today);
    await syncLogs(adas.server);

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncLogs(bisis.server);

    expect(await loadLogs()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("forgets one account's Logs when its first sync pushed them but could not pull", async () => {
    const adas = remote(() => {
      adas.goOffline();
      return Promise.resolve();
    });
    await setFlowForDate(day, "heavy", at("09:00"), today);
    expect(await syncLogs(adas.server)).toBe("failed");

    const bisis = remote();
    bisis.signInAs("bisi");
    await syncLogs(bisis.server);

    expect(await loadLogs()).toEqual([]);
    expect(bisis.rows.size).toBe(0);
  });

  it("a change she makes while a sync is under way is kept and pushed next time", async () => {
    const { server, rows } = remote(async () => {
      await setFlowForDate(day, "heavy", at("09:05"), today);
    });
    await setFlowForDate(day, "light", at("09:00"), today);

    await syncLogs(server);
    expect(await loadLogForDate(day)).toMatchObject({ flow: "heavy" });
    await syncLogs(server);

    expect(rows.get(day)?.flow).toBe("heavy");
  });

  it("a change made on a phone whose clock runs behind still beats what that phone last pulled", async () => {
    const { server, rows, fromOtherPhone } = remote();
    fromOtherPhone({ id: "log-1", date: day, ...EMPTY_LOG_DETAILS, flow: "light", updatedAt: at("11:00").toISOString() });
    await syncLogs(server);

    await setFlowForDate(day, "heavy", at("08:00"), today);
    await syncLogs(server);

    expect(rows.get(day)?.flow).toBe("heavy");
  });

  const fullDay: LogDetails = {
    flow: "medium",
    painScore: 8,
    painLocations: ["lower-abdomen"],
    symptomIds: ["headache", "nausea"],
    mood: "low",
    painReliefTaken: true,
    notes: "Rested all afternoon.",
  };

  it("a full day's Log reaches the server with pain, symptoms, mood, pain relief and notes", async () => {
    const { server, rows } = remote();

    await saveLogForDate(day, fullDay, at("09:00"), today);
    await syncLogs(server);

    expect(rows.get(day)).toMatchObject({ date: day, ...fullDay });
    expect(Object.keys(rows.get(day) ?? {}).sort()).not.toContain("medicationName");
    expect(Object.keys(rows.get(day) ?? {}).sort()).not.toContain("dose");
  });

  it("a day logged with pain and no flow syncs, and removing it removes it everywhere", async () => {
    const { server, rows, fromOtherPhone } = remote();
    const painOnly: LogDetails = { ...EMPTY_LOG_DETAILS, painScore: 6, painLocations: ["lower-back"], symptomIds: ["tiredness"] };

    await saveLogForDate(day, painOnly, at("09:00"), today);
    await syncLogs(server);
    expect(rows.get(day)).toMatchObject({ flow: null, painScore: 6, symptomIds: ["tiredness"] });

    fromOtherPhone({ id: "log-other", date: day, ...EMPTY_LOG_DETAILS, updatedAt: at("10:00").toISOString() });
    await syncLogs(server);
    expect(await loadLogs()).toEqual([]);
  });

  it("a full Log edited offline waits for sync, keeping every field", async () => {
    const { server, rows, goOffline, goOnline } = remote();
    goOffline();
    await saveLogForDate(day, fullDay, at("09:00"), today);

    expect(await syncLogs(server)).toBe("failed");
    goOnline();
    expect(await syncLogs(server)).toBe("synced");
    expect(rows.get(day)).toMatchObject({ ...fullDay });

    await removeLogForDate(day, at("09:30"));
    await syncLogs(server);
    expect(await loadLogs()).toEqual([]);
    expect(rows.get(day)).toMatchObject({ flow: null, painScore: null, notes: null });
  });
});
