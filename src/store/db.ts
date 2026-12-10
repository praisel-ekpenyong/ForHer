import { Dexie, type EntityTable } from "dexie";
import type { CircleMember, CircleMemberDetails } from "../circle/circleMembers.ts";
import type { Log, LogFlow } from "../logs/logs.ts";
import type { ListKey } from "../preferences/lists.ts";
import type { AcknowledgementRecord } from "../support-requests/acknowledgements.ts";
import type { SupportRequestRecord } from "../support-requests/supportRequests.ts";

/**
 * ForHer's on-phone database (spec, module 2). It holds local preferences,
 * the outbox of preference changes waiting to sync, and where sync got to;
 * her Circle Members, with their own outbox; her Logs (period days), with
 * theirs; her recent Support Requests, with their own outbox for the ones
 * sent offline; and the Acknowledgements of those requests, pulled from
 * the server.
 */
export interface Preference {
  key: string;
  value: unknown;
  /** When she last changed it, for preferences that sync (src/sync). */
  updatedAt?: string;
}

/** A synced preference list changed on this phone and not yet on the server. */
export interface OutboxEntry {
  key: ListKey;
  ids: string[];
  updatedAt: string;
}

/**
 * A Circle Member added, changed or removed on this phone and not yet on the
 * server. `details` is null for a removal.
 */
export interface CircleOutboxEntry {
  id: string;
  details: CircleMemberDetails | null;
  updatedAt: string;
}

/**
 * A period day logged, changed or removed on this phone and not yet on the
 * server, keyed by the day (one Log per day). `flow` is null for a removal.
 */
export interface LogOutboxEntry {
  date: string;
  id: string;
  flow: LogFlow | null;
  updatedAt: string;
}

/** How far sync has pulled, for one account: the newest server time seen. */
export interface SyncState {
  id: "preferences" | "circle-members" | "logs" | "support-requests" | "acknowledgements";
  userId: string;
  cursor: string | null;
}

export const db = new Dexie("forher") as Dexie & {
  preferences: EntityTable<Preference, "key">;
  outbox: EntityTable<OutboxEntry, "key">;
  syncState: EntityTable<SyncState, "id">;
  circleMembers: EntityTable<CircleMember, "id">;
  circleOutbox: EntityTable<CircleOutboxEntry, "id">;
  logs: EntityTable<Log, "id">;
  logOutbox: EntityTable<LogOutboxEntry, "date">;
  supportRequests: EntityTable<SupportRequestRecord, "id">;
  supportRequestOutbox: EntityTable<SupportRequestRecord, "id">;
  acknowledgements: EntityTable<AcknowledgementRecord, "id">;
};

db.version(1).stores({ preferences: "key" });
db.version(2).stores({ preferences: "key", outbox: "key", syncState: "id" });
db.version(3).stores({ preferences: "key", outbox: "key", syncState: "id", circleMembers: "id", circleOutbox: "id" });
// Logs (#5) and Support Requests (#11) each added their tables as version 4
// on their own branches, so version 5 holds both: a phone that ran either
// pilot build upgrades to it and gains the tables it was missing.
const version5 = {
  preferences: "key",
  outbox: "key",
  syncState: "id",
  circleMembers: "id",
  circleOutbox: "id",
  logs: "id, date",
  logOutbox: "date",
  supportRequests: "id",
  supportRequestOutbox: "id",
};
db.version(4).stores(version5);
db.version(5).stores(version5);
// Acknowledgements (#12) arrived after that reconciliation, so they are
// version 6: every phone on version 5 gains the table, nothing else moves.
db.version(6).stores({ ...version5, acknowledgements: "id" });
