import {
  MEDICAL_HELP_KIND,
  SUPPORT_REQUEST_KINDS,
  type RecordedSupportRequestKind,
} from "../support-requests/composer.ts";
import { db } from "../store/db.ts";
import { localChanges } from "../store/localChanges.ts";

/**
 * First-party pilot events (issue #20; ADR-0005). A row is only a
 * pseudonymous User ID (her auth user id, added by the server — see
 * supabase/migrations/20261217000000_pilot_events.sql), an event name from
 * the closed enum below, and a timestamp. There is deliberately no detail
 * column: "kind only" for a Support Request is carried inside the enum
 * value itself (`support-request-sent:call-me`), so the schema provably has
 * no health or free-text field to leak into.
 *
 * Events are queued on this phone first (`eventOutbox`) and pushed by
 * src/sync/eventSync.ts when she is back online — the same queue-or-nothing
 * deal as every other outbox. Recording is best-effort by design: it never
 * throws, so a storage failure can never break the feature that happened
 * (above all, opening Comfort Mode while in pain).
 */

/** Every pilot event name, closed: new names are a code + migration change, never free text. */
export const PILOT_EVENT_NAMES = [
  "onboarding-completed",
  "circle-member-added",
  "circle-invite-sent",
  ...[...SUPPORT_REQUEST_KINDS, MEDICAL_HELP_KIND].map((kind) => `support-request-sent:${kind}` as const),
  "acknowledgement-received",
  "comfort-mode-opened",
  "period-prep-opened",
  "doctor-report-generated",
  "quick-wipe",
  "plus-interest-tapped",
] as const;

export type PilotEventName = (typeof PILOT_EVENT_NAMES)[number];

export function isPilotEventName(name: string): name is PilotEventName {
  return (PILOT_EVENT_NAMES as readonly string[]).includes(name);
}

/** The event for a Support Request she just sent: its kind, and nothing else about it. */
export function supportRequestSentEventName(kind: RecordedSupportRequestKind): PilotEventName {
  return `support-request-sent:${kind}`;
}

/** One queued pilot event on this phone, waiting for sync (src/sync/eventSync.ts). */
export interface PendingPilotEvent {
  /** Made on the phone that recorded it, so a retried push is the same row. */
  id: string;
  eventName: PilotEventName;
  /** When it happened, by this phone's clock (ISO). */
  occurredAt: string;
}

/** Her queued pilot events, oldest first. */
export async function loadPendingEvents(): Promise<PendingPilotEvent[]> {
  const events = await db.eventOutbox.toArray();
  return events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id));
}

/**
 * Queues one pilot event and asks sync to push it. Answers false (never
 * throws) when the name is outside the closed enum or this phone's storage
 * failed: the feature that happened must never be broken by analytics.
 */
export async function recordEvent(
  eventName: PilotEventName,
  now: Date,
  deps: { newId?: () => string } = {},
): Promise<boolean> {
  if (!isPilotEventName(eventName)) return false;
  try {
    await db.eventOutbox.put({
      id: deps.newId?.() ?? crypto.randomUUID(),
      eventName,
      occurredAt: now.toISOString(),
    });
  } catch {
    return false;
  }
  localChanges.dispatchEvent(new Event("change"));
  return true;
}
