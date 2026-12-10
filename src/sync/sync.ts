import { LIST_KEYS, type ListKey } from "../preferences/lists.ts";
import { db } from "../store/db.ts";

/**
 * ForHer's own sync (ADR-0005; spec, module 2), for her preference lists.
 * Push the outbox, then pull anything the server changed since the cursor.
 * The server keeps the most recent edit, so after a pull this phone holds
 * the winner, except for changes still waiting in the outbox.
 */

export interface PushedList {
  key: ListKey;
  ids: string[];
  /** When she made the change, on the phone that made it. */
  updatedAt: string;
}

export interface ServerList extends PushedList {
  /** When the server accepted it: what the cursor counts by. */
  syncedAt: string;
}

/** The server, as sync sees it: Supabase in the app (supabaseServer.ts), a fake in tests. */
export interface PreferenceServer {
  /** Who is signed in on this phone, or null. */
  userId(): Promise<string | null>;
  /** Throws when the server can't be reached. */
  push(lists: readonly PushedList[]): Promise<void>;
  /** Her rows the server changed after `cursor`, or all of them for null. Throws when it can't be reached. */
  pullSince(cursor: string | null): Promise<ServerList[]>;
}

export type SyncOutcome = "synced" | "signed-out" | "failed";

export async function sync(server: PreferenceServer): Promise<SyncOutcome> {
  const userId = await server.userId().catch(() => null);
  if (!userId) return "signed-out";
  try {
    const state = await db.syncState.get("preferences");
    if (state && state.userId !== userId) await forgetAccount();
    // Claimed before anything is sent, so a sync that fails part-way still
    // leaves a record of whose lists these are (#58).
    if (state?.userId !== userId) await db.syncState.put({ id: "preferences", userId, cursor: null });
    const pending: PushedList[] = await db.outbox.toArray();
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
 * forget that User's lists and unsent changes, so none of them is shown to, or
 * pushed into, the new account. Her server copy keeps what reached it. Changes
 * made before any account tried to sync on this phone are kept and go to the
 * first one that signs in.
 */
async function forgetAccount(): Promise<void> {
  await db.transaction("rw", db.preferences, db.outbox, db.syncState, async () => {
    await db.outbox.clear();
    await db.preferences.bulkDelete([...LIST_KEYS]);
    await db.syncState.delete("preferences");
  });
}

/** Takes pushed changes off the outbox, unless she changed them again meanwhile. */
async function clearPushed(pushed: readonly PushedList[]): Promise<void> {
  await db.transaction("rw", db.outbox, async () => {
    for (const list of pushed) {
      const current = await db.outbox.get(list.key);
      if (current?.updatedAt === list.updatedAt) await db.outbox.delete(list.key);
    }
  });
}

async function applyPulled(userId: string, cursor: string | null, pulled: readonly ServerList[]): Promise<void> {
  await db.transaction("rw", db.preferences, db.outbox, db.syncState, async () => {
    let newest = cursor;
    for (const row of pulled) {
      if (newest === null || row.syncedAt > newest) newest = row.syncedAt;
      // A change she made here since the push wins until it reaches the server.
      if (await db.outbox.get(row.key)) continue;
      await db.preferences.put({ key: row.key, value: { ids: row.ids }, updatedAt: row.updatedAt });
    }
    await db.syncState.put({ id: "preferences", userId, cursor: newest });
  });
}
