import { isEmptyLogDetails, type LogDetails } from "../logs/logs.ts";
import { db } from "../store/db.ts";
import type { SyncOutcome } from "./sync.ts";

/**
 * ForHer's own sync (ADR-0005; spec, module 2) for her Logs, on the same
 * pattern as preference and Circle Member sync: push the outbox, then pull
 * anything the server changed since the cursor. The server keeps the most
 * recent edit, one row per day. A removed Log travels as a row holding
 * nothing she recorded, so her other phones remove that day too.
 */

export interface PushedLog extends LogDetails {
  id: string;
  /** The day logged, `YYYY-MM-DD`: the sync key, one Log per day. */
  date: string;
  /** When she made the change, on the phone that made it. */
  updatedAt: string;
}

export interface ServerLog extends PushedLog {
  /** When the server accepted it: what the cursor counts by. */
  syncedAt: string;
}

/** The server, as Log sync sees it: Supabase in the app (supabaseLogServer.ts), a fake in tests. */
export interface LogServer {
  /** Who is signed in on this phone, or null. */
  userId(): Promise<string | null>;
  /** Throws when the server can't be reached. */
  push(logs: readonly PushedLog[]): Promise<void>;
  /** Her rows the server changed after `cursor`, or all of them for null. Throws when it can't be reached. */
  pullSince(cursor: string | null): Promise<ServerLog[]>;
}

const STATE_ID = "logs";

export async function syncLogs(server: LogServer): Promise<SyncOutcome> {
  const userId = await server.userId().catch(() => null);
  if (!userId) return "signed-out";
  try {
    const state = await db.syncState.get(STATE_ID);
    if (state && state.userId !== userId) await forgetAccount();
    // Claimed before anything is sent, so a sync that fails part-way still
    // leaves a record of whose Logs these are.
    if (state?.userId !== userId) await db.syncState.put({ id: STATE_ID, userId, cursor: null });
    const pending: PushedLog[] = await db.logOutbox.toArray();
    if (pending.length > 0) {
      await server.push(pending);
      await clearPushed(pending);
    }
    const cursor = state?.userId === userId ? state.cursor : null;
    await applyPulled(userId, cursor, await server.pullSince(cursor));
    return "synced";
  } catch {
    // Offline or the server failed: the outbox keeps every change for next time.
    return "failed";
  }
}

/**
 * Another account signed in on a phone that last tried to sync someone else:
 * forget that User's Logs and unsent changes, so none of them is shown to, or
 * pushed into, the new account. Logs made before any account tried to sync
 * on this phone are kept and go to the first one that signs in.
 */
async function forgetAccount(): Promise<void> {
  await db.transaction("rw", db.logs, db.logOutbox, db.syncState, async () => {
    await db.logOutbox.clear();
    await db.logs.clear();
    await db.syncState.delete(STATE_ID);
  });
}

/** Takes pushed changes off the outbox, unless she changed them again meanwhile. */
async function clearPushed(pushed: readonly PushedLog[]): Promise<void> {
  await db.transaction("rw", db.logOutbox, async () => {
    for (const log of pushed) {
      const current = await db.logOutbox.get(log.date);
      if (current?.updatedAt === log.updatedAt) await db.logOutbox.delete(log.date);
    }
  });
}

async function applyPulled(userId: string, cursor: string | null, pulled: readonly ServerLog[]): Promise<void> {
  await db.transaction("rw", db.logs, db.logOutbox, db.syncState, async () => {
    let newest = cursor;
    for (const row of pulled) {
      if (newest === null || row.syncedAt > newest) newest = row.syncedAt;
      // A change she made here since the push wins until it reaches the server.
      if (await db.logOutbox.get(row.date)) continue;
      // One Log per day: the server's row for a day replaces hers for that
      // day, even when her other phone logged it under a different id.
      await db.logs.where("date").equals(row.date).delete();
      const details: LogDetails = {
        flow: row.flow,
        painScore: row.painScore,
        painLocations: row.painLocations,
        symptomIds: row.symptomIds,
        mood: row.mood,
        painReliefTaken: row.painReliefTaken,
        notes: row.notes,
      };
      if (!isEmptyLogDetails(details)) {
        await db.logs.put({ id: row.id, date: row.date, ...details, updatedAt: row.updatedAt });
      }
    }
    await db.syncState.put({ id: STATE_ID, userId, cursor: newest });
  });
}
