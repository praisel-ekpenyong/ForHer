import { db } from "../store/db.ts";
import type { SupportRequestRecord } from "../support-requests/supportRequests.ts";
import type { SyncOutcome } from "./sync.ts";

/**
 * ForHer's own sync (ADR-0005; spec, module 2) for her Support Requests, on
 * the same pattern as Circle Member sync (circleSync.ts): push the outbox,
 * then pull anything the server accepted since the cursor. Support Requests
 * are history she adds to, never edits: pushing one the server already has
 * changes nothing, and a pulled record simply joins — and counts towards —
 * the ones on this phone. Only offline requests wait in the outbox; an
 * online one is already on the server (see supportRequests.ts).
 */

export type PushedSupportRequest = SupportRequestRecord;

export interface ServerSupportRequest extends SupportRequestRecord {
  /** When the server accepted it: what the cursor counts by. */
  syncedAt: string;
}

/** The server, as Support Request sync sees it: Supabase in the app (supabaseSupportRequestServer.ts), a fake in tests. */
export interface SupportRequestServer {
  /** Who is signed in on this phone, or null. */
  userId(): Promise<string | null>;
  /** Throws when the server can't be reached. */
  push(requests: readonly PushedSupportRequest[]): Promise<void>;
  /** Her rows the server accepted after `cursor`, or all of them for null. Throws when it can't be reached. */
  pullSince(cursor: string | null): Promise<ServerSupportRequest[]>;
}

const STATE_ID = "support-requests";

export async function syncSupportRequests(server: SupportRequestServer): Promise<SyncOutcome> {
  const userId = await server.userId().catch(() => null);
  if (!userId) return "signed-out";
  try {
    const state = await db.syncState.get(STATE_ID);
    if (state && state.userId !== userId) await forgetAccount();
    // Claimed before anything is sent, so a sync that fails part-way still
    // leaves a record of whose Support Requests these are.
    if (state?.userId !== userId) await db.syncState.put({ id: STATE_ID, userId, cursor: null });
    const pending: PushedSupportRequest[] = await db.supportRequestOutbox.toArray();
    if (pending.length > 0) {
      await server.push(pending);
      await clearPushed(pending);
    }
    const cursor = state?.userId === userId ? state.cursor : null;
    await applyPulled(userId, cursor, await server.pullSince(cursor));
    return "synced";
  } catch {
    // Offline or the server failed: the outbox keeps every record for next time.
    return "failed";
  }
}

/**
 * Another account signed in on a phone that last tried to sync someone else:
 * forget that User's Support Requests and unsent records, so none of them is
 * shown to, or pushed into, the new account. Records added before any
 * account tried to sync on this phone are kept and go to the first one that
 * signs in.
 */
async function forgetAccount(): Promise<void> {
  await db.transaction("rw", db.supportRequests, db.supportRequestOutbox, db.syncState, async () => {
    await db.supportRequestOutbox.clear();
    await db.supportRequests.clear();
    await db.syncState.delete(STATE_ID);
  });
}

/** Takes pushed records off the outbox, unless the same request was queued again meanwhile. */
async function clearPushed(pushed: readonly PushedSupportRequest[]): Promise<void> {
  await db.transaction("rw", db.supportRequestOutbox, async () => {
    for (const request of pushed) {
      const current = await db.supportRequestOutbox.get(request.id);
      if (current && current.createdAt === request.createdAt && current.tokenHash === request.tokenHash) {
        await db.supportRequestOutbox.delete(request.id);
      }
    }
  });
}

async function applyPulled(userId: string, cursor: string | null, pulled: readonly ServerSupportRequest[]): Promise<void> {
  await db.transaction("rw", db.supportRequests, db.supportRequestOutbox, db.syncState, async () => {
    let newest = cursor;
    for (const row of pulled) {
      if (newest === null || row.syncedAt > newest) newest = row.syncedAt;
      // A request still waiting in the outbox wins on this phone until it reaches the server.
      if (await db.supportRequestOutbox.get(row.id)) continue;
      await db.supportRequests.put({
        id: row.id,
        kind: row.kind,
        recipientMemberIds: row.recipientMemberIds,
        locationAttached: row.locationAttached,
        createdOffline: row.createdOffline,
        tokenHash: row.tokenHash,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
      });
    }
    await db.syncState.put({ id: STATE_ID, userId, cursor: newest });
  });
}
