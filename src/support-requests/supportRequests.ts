import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { messageText } from "../circle/wording.ts";
import type { Dispatch } from "../dispatch/dispatch.ts";
import type { Position } from "../location/location.ts";
import { db } from "../store/db.ts";
import { localChanges } from "../store/localChanges.ts";
import {
  composeSupportRequestLinks,
  type ComposedSupportRequest,
  type SupportRequestKind,
  type SupportRequestRecipient,
} from "./composer.ts";

/**
 * Her recent Support Requests on this phone (issue #11), and sending one.
 * The record is written here first — so it counts towards the kinds she uses
 * most, and survives leaving the app to send — and, when it was made offline
 * (or the server could not be reached), queued in the outbox for
 * src/sync/supportRequestSync to push when she is back online. An online
 * request is registered on the server first, which returns an unguessable
 * token for the "On it" link; only the token's SHA-256 hash is kept, here
 * and on the server. The server also keeps the message text itself, so the
 * Acknowledgement page can show it to the Circle Member who taps it
 * (issue #12); this phone does not. The message itself always leaves from
 * her own phone through Dispatch (ADR-0008), after a silent copy to the
 * clipboard as a backup (docs/device-test-outbound-links.md).
 */
export interface SupportRequestRecord {
  /** Made on the phone that sent it, so it is the same on every phone. */
  id: string;
  kind: SupportRequestKind;
  recipientMemberIds: string[];
  /** Whether the message carried a map link to her location. */
  locationAttached: boolean;
  /** Made without a server record (and so without an "On it" link). */
  createdOffline: boolean;
  /** SHA-256 of the "On it" token, hex. Null for an offline request. */
  tokenHash: string | null;
  /** When the "On it" link stops working, 24 hours after an online request. Null offline. */
  expiresAt: string | null;
  /** When she sent it, by this phone's clock. */
  createdAt: string;
}

/** A Support Request before the server has had its say: what registration takes. */
export interface NewSupportRequest {
  id: string;
  kind: SupportRequestKind;
  recipientMemberIds: string[];
  locationAttached: boolean;
  createdOffline: boolean;
  /**
   * The message text as sent (without its link and location lines), kept on
   * the server so the public Acknowledgement page can show the Circle
   * Member the discreet request she asked for (issue #12). It is the text
   * for the first recipient; Comfort Mode sends to one Circle Member at a
   * time. Never stored on this phone's record, and never sent for an
   * offline request, which has no page to show it on.
   */
  requestText: string;
  createdAt: string;
}

/**
 * The server, as sending sees it: registering an online request returns the
 * raw "On it" token (the server keeps only its hash) and when it expires.
 * Throws when the server can't be reached or she is signed out; sending
 * falls back to the offline path, queued for sync.
 */
export interface SupportRequestRegistrar {
  register(request: NewSupportRequest): Promise<{ token: string; expiresAt: string }>;
}

export interface SendSupportRequestInput {
  kind: SupportRequestKind;
  recipients: readonly SupportRequestRecipient[];
  /** Her "attach my location" choice for this send. */
  attachLocation: boolean;
  /** Where she is, when she has one to attach. */
  position: Position | null;
  /** Whether she has data right now. */
  online: boolean;
}

export interface SendSupportRequestDeps {
  dispatch: Dispatch;
  /** Null when this build has no server to register with. */
  registrar: SupportRequestRegistrar | null;
  now: Date;
  /** Where the app is served from, for the "On it" link. */
  origin: string;
  /** Copies a message to the clipboard as a silent backup before it leaves. */
  copyText?: (text: string) => Promise<void>;
  newId?: () => string;
}

/** SHA-256 of `text`, hex-encoded: how an "On it" token is kept (only its hash, anywhere). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The clipboard backup the device test asked for; sending swallows its failures. */
export async function copyTextToClipboard(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

export async function loadSupportRequests(): Promise<SupportRequestRecord[]> {
  const records = await db.supportRequests.toArray();
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

/** How often she has used each kind, from the records on this phone. */
export function supportRequestUses(records: readonly SupportRequestRecord[]): Map<SupportRequestKind, number> {
  const uses = new Map<SupportRequestKind, number>();
  for (const record of records) uses.set(record.kind, (uses.get(record.kind) ?? 0) + 1);
  return uses;
}

/** Her recent Support Requests, kept current as she sends or sync changes them; undefined until storage answers. */
export function useSupportRequestRecords(): SupportRequestRecord[] | undefined {
  const [records, setRecords] = useState<SupportRequestRecord[]>();
  useEffect(() => {
    const subscription = liveQuery(loadSupportRequests).subscribe({
      next: setRecords,
      error: () => { setRecords([]); },
    });
    return () => { subscription.unsubscribe(); };
  }, []);
  return records;
}

export async function sendSupportRequest(
  input: SendSupportRequestInput,
  deps: SendSupportRequestDeps,
): Promise<{ record: SupportRequestRecord; links: ComposedSupportRequest[] }> {
  if (input.recipients.length === 0) throw new Error("A Support Request needs someone to send it to");
  const firstRecipient = input.recipients[0];
  if (!firstRecipient) throw new Error("A Support Request needs someone to send it to");
  const attached = input.attachLocation && input.position !== null;
  const request: NewSupportRequest = {
    id: deps.newId?.() ?? crypto.randomUUID(),
    kind: input.kind,
    recipientMemberIds: input.recipients.map((recipient) => recipient.id),
    locationAttached: attached,
    createdOffline: true,
    requestText: messageText(input.kind, firstRecipient),
    createdAt: deps.now.toISOString(),
  };

  let token: string | null = null;
  let expiresAt: string | null = null;
  if (input.online && deps.registrar) {
    try {
      const registered = await deps.registrar.register({ ...request, createdOffline: false });
      token = registered.token;
      expiresAt = registered.expiresAt;
    } catch {
      // No data, the server is down, or she is signed out: the offline path
      // below (SMS, no link) and the record queues for sync.
      token = null;
      expiresAt = null;
    }
  }

  const record: SupportRequestRecord = {
    id: request.id,
    kind: request.kind,
    recipientMemberIds: request.recipientMemberIds,
    locationAttached: request.locationAttached,
    createdOffline: token === null,
    tokenHash: token === null ? null : await sha256Hex(token),
    expiresAt: token === null ? null : expiresAt,
    createdAt: request.createdAt,
  };
  const links = composeSupportRequestLinks({
    kind: input.kind,
    recipients: input.recipients,
    online: token !== null,
    location: attached ? input.position : null,
    onItLink: token === null ? null : `${deps.origin}/on-it/${token}`,
  });

  await db.transaction("rw", db.supportRequests, db.supportRequestOutbox, async () => {
    await db.supportRequests.put(record);
    if (record.createdOffline) await db.supportRequestOutbox.put(record);
  });
  localChanges.dispatchEvent(new Event("change"));

  const copyText = deps.copyText ?? copyTextToClipboard;
  for (const composed of links) {
    try {
      await copyText(composed.text);
    } catch {
      // Silent backup only: having no usable clipboard must never stop help leaving.
    }
    deps.dispatch.open(composed.link);
  }
  return { record, links };
}
