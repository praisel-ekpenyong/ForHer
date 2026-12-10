import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { db } from "../store/db.ts";

/**
 * Acknowledgements of her Support Requests (issue #12): a Circle Member
 * tapping the "On it" link in her message. One is recorded on the server
 * against the request and pulled here by src/sync/acknowledgementSync, so
 * Home can show each recent request as Sent or On it (and by whom) —
 * behind App Lock, never in PIN-free Comfort Mode (#61).
 * The Circle Member needs no account and never reaches this phone's copy:
 * all that lands here is who acted, and when.
 */
export interface AcknowledgementRecord {
  /** Made by the server when the Acknowledgement was recorded. */
  id: string;
  /** The Support Request it answers. */
  requestId: string;
  /**
   * The Circle Member who tapped, when the request went to one person (the
   * way Comfort Mode sends). Null when the request went to several people
   * under one link, so the server could not tell who tapped.
   */
  memberId: string | null;
  /** That Circle Member's name as it was when she acknowledged, if known. */
  memberName: string | null;
  /** When she tapped "On it", by the server's clock. */
  acknowledgedAt: string;
}

/** What she sees beside a recent Support Request: not yet answered, or answered. */
export type SupportRequestStatus =
  | { state: "sent" }
  | { state: "on-it"; memberName: string | null; acknowledgedAt: string };

export async function loadAcknowledgements(): Promise<AcknowledgementRecord[]> {
  const records = await db.acknowledgements.toArray();
  return records.sort(
    (a, b) => b.acknowledgedAt.localeCompare(a.acknowledgedAt) || b.id.localeCompare(a.id),
  );
}

/** Her Acknowledgements, kept current as sync pulls them; undefined until storage answers. */
export function useAcknowledgements(): AcknowledgementRecord[] | undefined {
  const [records, setRecords] = useState<AcknowledgementRecord[]>();
  useEffect(() => {
    const subscription = liveQuery(loadAcknowledgements).subscribe({
      next: setRecords,
      error: () => { setRecords([]); },
    });
    return () => { subscription.unsubscribe(); };
  }, []);
  return records;
}

/** The earliest Acknowledgement of a request: the first tap is the one that told her. */
export function acknowledgementForRequest(
  acknowledgements: readonly AcknowledgementRecord[],
  requestId: string,
): AcknowledgementRecord | undefined {
  return acknowledgements
    .filter((acknowledgement) => acknowledgement.requestId === requestId)
    .sort((a, b) => a.acknowledgedAt.localeCompare(b.acknowledgedAt) || a.id.localeCompare(b.id))[0];
}

/** Sent until a Circle Member acknowledges, then On it — and by whom, when known. */
export function supportRequestStatus(
  acknowledgements: readonly AcknowledgementRecord[],
  requestId: string,
): SupportRequestStatus {
  const acknowledgement = acknowledgementForRequest(acknowledgements, requestId);
  if (!acknowledgement) return { state: "sent" };
  return {
    state: "on-it",
    memberName: acknowledgement.memberName,
    acknowledgedAt: acknowledgement.acknowledgedAt,
  };
}
