import type { PendingPilotEvent } from "../events/events.ts";
import { db } from "../store/db.ts";
import type { SyncOutcome } from "./sync.ts";

/**
 * ForHer's own sync (ADR-0005; issue #20) for pilot events — push-only, the
 * simplest of the sync domains: an event is made on this phone and only ever
 * goes to the server, never back. There is no pull and no cursor work; the
 * syncState row exists for the claim-before-push (the #43/#58 pattern)
 * alone, so another account signing in on this phone never inherits her
 * unsent events. Events made before any account has synced on this phone go
 * to the first account that signs in, like Support Requests made offline.
 * A failed push leaves the queue untouched for next time: an event that
 * cannot be sent yet must never break (or be lost by) the feature that made it.
 */

export interface EventServer {
  /** Who is signed in on this phone, or null. */
  userId(): Promise<string | null>;
  /** Throws when the server can't be reached. Re-pushing an event changes nothing. */
  push(events: readonly PendingPilotEvent[]): Promise<void>;
}

const STATE_ID = "events";

export async function syncEvents(server: EventServer): Promise<SyncOutcome> {
  const userId = await server.userId().catch(() => null);
  if (!userId) return "signed-out";
  try {
    const state = await db.syncState.get(STATE_ID);
    if (state && state.userId !== userId) await forgetAccount();
    // Claimed before anything is sent, so a sync that fails part-way still
    // leaves a record of whose queue this is.
    if (state?.userId !== userId) await db.syncState.put({ id: STATE_ID, userId, cursor: null });
    const pending = await db.eventOutbox.toArray();
    if (pending.length > 0) {
      await server.push(pending);
      await clearPushed(pending);
    }
    return "synced";
  } catch {
    // Offline or the server failed: the queue keeps every event for next time.
    return "failed";
  }
}

/**
 * Another account signed in on a phone that last tried to sync someone else:
 * forget that User's unsent events, so none of them is pushed into the new
 * account. Events recorded before any account tried to sync on this phone
 * are kept and go to the first one that signs in (see the header).
 */
async function forgetAccount(): Promise<void> {
  await db.transaction("rw", db.eventOutbox, db.syncState, async () => {
    await db.eventOutbox.clear();
    await db.syncState.delete(STATE_ID);
  });
}

/** Takes pushed events off the queue, unless the same event was queued again meanwhile. */
async function clearPushed(pushed: readonly PendingPilotEvent[]): Promise<void> {
  await db.transaction("rw", db.eventOutbox, async () => {
    for (const event of pushed) {
      const current = await db.eventOutbox.get(event.id);
      if (current && current.eventName === event.eventName && current.occurredAt === event.occurredAt) {
        await db.eventOutbox.delete(event.id);
      }
    }
  });
}
