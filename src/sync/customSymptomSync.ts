import { db } from "../store/db.ts";
import type { SyncOutcome } from "./sync.ts";

/**
 * ForHer's own sync (ADR-0005; spec, module 2) for her custom symptoms, on
 * the same pattern as Circle Member sync (circleSync.ts): push the outbox,
 * then pull anything the server changed since the cursor. The server keeps
 * the most recent edit. A removed custom symptom travels as a row with no
 * name, so her other phones remove it too.
 */

export interface PushedCustomSymptom {
  id: string;
  /** Null when she removed this custom symptom. */
  name: string | null;
  /** When she made the change, on the phone that made it. */
  updatedAt: string;
}

export interface ServerCustomSymptom extends PushedCustomSymptom {
  /** When the server accepted it: what the cursor counts by. */
  syncedAt: string;
}

/** The server, as custom symptom sync sees it: Supabase in the app (supabaseCustomSymptomServer.ts), a fake in tests. */
export interface CustomSymptomServer {
  /** Who is signed in on this phone, or null. */
  userId(): Promise<string | null>;
  /** Throws when the server can't be reached. */
  push(symptoms: readonly PushedCustomSymptom[]): Promise<void>;
  /** Her rows the server changed after `cursor`, or all of them for null. Throws when it can't be reached. */
  pullSince(cursor: string | null): Promise<ServerCustomSymptom[]>;
}

const STATE_ID = "custom-symptoms";

export async function syncCustomSymptoms(server: CustomSymptomServer): Promise<SyncOutcome> {
  const userId = await server.userId().catch(() => null);
  if (!userId) return "signed-out";
  try {
    const state = await db.syncState.get(STATE_ID);
    if (state && state.userId !== userId) await forgetAccount();
    // Claimed before anything is sent, so a sync that fails part-way still
    // leaves a record of whose custom symptoms these are.
    if (state?.userId !== userId) await db.syncState.put({ id: STATE_ID, userId, cursor: null });
    const pending: PushedCustomSymptom[] = await db.customSymptomOutbox.toArray();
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
 * forget that User's custom symptoms and unsent changes, so none of them is
 * shown to, or pushed into, the new account. Custom symptoms made before any
 * account tried to sync on this phone are kept and go to the first one that
 * signs in.
 */
async function forgetAccount(): Promise<void> {
  await db.transaction("rw", db.customSymptoms, db.customSymptomOutbox, db.syncState, async () => {
    await db.customSymptomOutbox.clear();
    await db.customSymptoms.clear();
    await db.syncState.delete(STATE_ID);
  });
}

/** Takes pushed changes off the outbox, unless she changed them again meanwhile. */
async function clearPushed(pushed: readonly PushedCustomSymptom[]): Promise<void> {
  await db.transaction("rw", db.customSymptomOutbox, async () => {
    for (const symptom of pushed) {
      const current = await db.customSymptomOutbox.get(symptom.id);
      if (current?.updatedAt === symptom.updatedAt) await db.customSymptomOutbox.delete(symptom.id);
    }
  });
}

async function applyPulled(userId: string, cursor: string | null, pulled: readonly ServerCustomSymptom[]): Promise<void> {
  await db.transaction("rw", db.customSymptoms, db.customSymptomOutbox, db.syncState, async () => {
    let newest = cursor;
    for (const row of pulled) {
      if (newest === null || row.syncedAt > newest) newest = row.syncedAt;
      // A change she made here since the push wins until it reaches the server.
      if (await db.customSymptomOutbox.get(row.id)) continue;
      if (row.name !== null) await db.customSymptoms.put({ id: row.id, name: row.name, updatedAt: row.updatedAt });
      else await db.customSymptoms.delete(row.id);
    }
    await db.syncState.put({ id: STATE_ID, userId, cursor: newest });
  });
}
