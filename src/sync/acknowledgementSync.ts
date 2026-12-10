import { db } from "../store/db.ts";
import { localChanges } from "../store/localChanges.ts";
import type { AcknowledgementRecord } from "../support-requests/acknowledgements.ts";
import type { SyncOutcome } from "./sync.ts";

/**
 * ForHer's own sync (ADR-0005; issue #12) for Acknowledgements, on the same
 * pattern as Support Request sync (supportRequestSync.ts) minus the push:
 * an Acknowledgement is only ever made on the server, when a Circle Member
 * taps "On it" on her own phone, so this side only pulls what the server
 * accepted since the cursor. That is what lets Comfort Mode refresh a
 * request from Sent to On it when the app opens or regains focus (the
 * visibility trigger in background.ts): no local change is involved.
 */

export interface ServerAcknowledgement extends AcknowledgementRecord {
  /** When the server accepted it: what the cursor counts by. */
  syncedAt: string;
}

/** The server, as Acknowledgement sync sees it: Supabase in the app (supabaseAcknowledgementServer.ts), a fake in tests. */
export interface AcknowledgementServer {
  /** Who is signed in on this phone, or null. */
  userId(): Promise<string | null>;
  /** Her rows the server accepted after `cursor`, or all of them for null. Throws when it can't be reached. */
  pullSince(cursor: string | null): Promise<ServerAcknowledgement[]>;
}

const STATE_ID = "acknowledgements";

export async function syncAcknowledgements(server: AcknowledgementServer): Promise<SyncOutcome> {
  const userId = await server.userId().catch(() => null);
  if (!userId) return "signed-out";
  try {
    const state = await db.syncState.get(STATE_ID);
    if (state && state.userId !== userId) await forgetAccount();
    // Claimed before anything is pulled, so a sync that fails part-way still
    // leaves a record of whose Acknowledgements these are.
    if (state?.userId !== userId) await db.syncState.put({ id: STATE_ID, userId, cursor: null });
    const cursor = state?.userId === userId ? state.cursor : null;
    // Had this phone synced for her before? A null cursor alone cannot say:
    // it also means "synced, with nothing to pull yet" — and her first-ever
    // Acknowledgement after that is a receipt, not backlog (issue #20).
    const received = await applyPulled(userId, cursor, state?.userId === userId, await server.pullSince(cursor));
    // A newly received Acknowledgement queued a pilot event (issue #20):
    // ask sync to push it straight away rather than waiting for next time.
    if (received > 0) localChanges.dispatchEvent(new Event("change"));
    return "synced";
  } catch {
    // Offline or the server failed: keep what this phone already has.
    return "failed";
  }
}

/**
 * Another account signed in on a phone that last tried to sync someone else:
 * forget that User's Acknowledgements, so none of them is shown to the new
 * account. Acknowledgements are hers alone (her own Support Requests), so
 * nothing here is ever pushed anywhere.
 */
async function forgetAccount(): Promise<void> {
  await db.transaction("rw", db.acknowledgements, db.syncState, async () => {
    await db.acknowledgements.clear();
    await db.syncState.delete(STATE_ID);
  });
}

async function applyPulled(
  userId: string,
  cursor: string | null,
  hadSyncedBefore: boolean,
  pulled: readonly ServerAcknowledgement[],
): Promise<number> {
  let received = 0;
  await db.transaction("rw", db.acknowledgements, db.syncState, db.eventOutbox, async () => {
    let newest = cursor;
    for (const row of pulled) {
      if (newest === null || row.syncedAt > newest) newest = row.syncedAt;
      const alreadyHere = (await db.acknowledgements.get(row.id)) !== undefined;
      await db.acknowledgements.put({
        id: row.id,
        requestId: row.requestId,
        memberId: row.memberId,
        memberName: row.memberName,
        acknowledgedAt: row.acknowledgedAt,
      });
      // Pilot event (issue #20): an Acknowledgement reaching this phone for
      // the first time, after the first sync — the first sync's backlog and
      // rows pulled twice by the cursor overlap are not new receipts.
      if (!alreadyHere && hadSyncedBefore) {
        received += 1;
        await db.eventOutbox.put({
          id: crypto.randomUUID(),
          eventName: "acknowledgement-received",
          occurredAt: row.acknowledgedAt,
        });
      }
    }
    await db.syncState.put({ id: STATE_ID, userId, cursor: newest });
  });
  return received;
}
