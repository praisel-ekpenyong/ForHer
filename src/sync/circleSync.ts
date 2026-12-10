import type { CircleMemberDetails } from "../circle/circleMembers.ts";
import { db } from "../store/db.ts";
import type { SyncOutcome } from "./sync.ts";

/**
 * ForHer's own sync (ADR-0005; spec, module 2) for her Circle Members, on the
 * same pattern as preference sync (sync.ts): push the outbox, then pull
 * anything the server changed since the cursor. The server keeps the most
 * recent edit. A removed Circle Member travels as a row with no details, so
 * her other phones remove them too.
 */

export interface PushedCircleMember {
  id: string;
  /** Null when she removed this Circle Member. */
  details: CircleMemberDetails | null;
  /** When she made the change, on the phone that made it. */
  updatedAt: string;
}

export interface ServerCircleMember extends PushedCircleMember {
  /** When the server accepted it: what the cursor counts by. */
  syncedAt: string;
}

/** The server, as Circle Member sync sees it: Supabase in the app (supabaseCircleServer.ts), a fake in tests. */
export interface CircleServer {
  /** Who is signed in on this phone, or null. */
  userId(): Promise<string | null>;
  /** Throws when the server can't be reached. */
  push(members: readonly PushedCircleMember[]): Promise<void>;
  /** Her rows the server changed after `cursor`, or all of them for null. Throws when it can't be reached. */
  pullSince(cursor: string | null): Promise<ServerCircleMember[]>;
}

const STATE_ID = "circle-members";

export async function syncCircle(server: CircleServer): Promise<SyncOutcome> {
  const userId = await server.userId().catch(() => null);
  if (!userId) return "signed-out";
  try {
    const state = await db.syncState.get(STATE_ID);
    if (state && state.userId !== userId) await forgetAccount();
    // Claimed before anything is sent, so a sync that fails part-way still
    // leaves a record of whose Circle Members these are.
    if (state?.userId !== userId) await db.syncState.put({ id: STATE_ID, userId, cursor: null });
    const pending: PushedCircleMember[] = await db.circleOutbox.toArray();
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
 * forget that User's Circle Members and unsent changes, so none of them is
 * shown to, or pushed into, the new account. Circle Members added before any
 * account tried to sync on this phone are kept and go to the first one that
 * signs in.
 */
async function forgetAccount(): Promise<void> {
  await db.transaction("rw", db.circleMembers, db.circleOutbox, db.syncState, async () => {
    await db.circleOutbox.clear();
    await db.circleMembers.clear();
    await db.syncState.delete(STATE_ID);
  });
}

/** Takes pushed changes off the outbox, unless she changed them again meanwhile. */
async function clearPushed(pushed: readonly PushedCircleMember[]): Promise<void> {
  await db.transaction("rw", db.circleOutbox, async () => {
    for (const member of pushed) {
      const current = await db.circleOutbox.get(member.id);
      if (current?.updatedAt === member.updatedAt) await db.circleOutbox.delete(member.id);
    }
  });
}

async function applyPulled(userId: string, cursor: string | null, pulled: readonly ServerCircleMember[]): Promise<void> {
  await db.transaction("rw", db.circleMembers, db.circleOutbox, db.syncState, async () => {
    let newest = cursor;
    for (const row of pulled) {
      if (newest === null || row.syncedAt > newest) newest = row.syncedAt;
      // A change she made here since the push wins until it reaches the server.
      if (await db.circleOutbox.get(row.id)) continue;
      if (row.details) await db.circleMembers.put({ id: row.id, ...row.details, updatedAt: row.updatedAt });
      else await db.circleMembers.delete(row.id);
    }
    await db.syncState.put({ id: STATE_ID, userId, cursor: newest });
  });
}
