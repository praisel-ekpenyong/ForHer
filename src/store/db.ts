import { Dexie, type EntityTable } from "dexie";
import type { CircleMember, CircleMemberDetails } from "../circle/circleMembers.ts";
import type { CustomSymptom } from "../logs/customSymptoms.ts";
import type { Log, LogDetails } from "../logs/logs.ts";
import type { ListKey } from "../preferences/lists.ts";
import type { SupportRequestRecord } from "../support-requests/supportRequests.ts";

/**
 * ForHer's on-phone database (spec, module 2). It holds local preferences,
 * the outbox of preference changes waiting to sync, and where sync got to;
 * her Circle Members, with their own outbox; her Logs (period days), with
 * theirs; and her recent Support Requests, with their own outbox for the
 * ones sent offline.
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
 * A day's Log logged, changed or removed on this phone and not yet on the
 * server, keyed by the day (one Log per day). A removal holds no details.
 */
export interface LogOutboxEntry extends LogDetails {
  date: string;
  id: string;
  updatedAt: string;
}

/**
 * A custom symptom created, renamed or removed on this phone and not yet on
 * the server. `name` is null for a removal.
 */
export interface CustomSymptomOutboxEntry {
  id: string;
  name: string | null;
  updatedAt: string;
}

/** How far sync has pulled, for one account: the newest server time seen. */
export interface SyncState {
  id: "preferences" | "circle-members" | "logs" | "custom-symptoms" | "support-requests";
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
  customSymptoms: EntityTable<CustomSymptom, "id">;
  customSymptomOutbox: EntityTable<CustomSymptomOutboxEntry, "id">;
  supportRequests: EntityTable<SupportRequestRecord, "id">;
  supportRequestOutbox: EntityTable<SupportRequestRecord, "id">;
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
// Custom symptoms (#7) added their tables as version 6. Logs written by
// earlier versions hold only flow; give their missing fields the empty
// values the full daily Log uses for "nothing recorded".
db.version(6)
  .stores({ ...version5, customSymptoms: "id", customSymptomOutbox: "id" })
  .upgrade(async (tx) => {
    for (const table of [tx.table("logs"), tx.table("logOutbox")]) {
      await table.toCollection().modify((row: Record<string, unknown>) => {
        row.painScore ??= null;
        row.painLocations ??= [];
        row.symptomIds ??= [];
        row.mood ??= null;
        row.painReliefTaken ??= null;
        row.notes ??= null;
      });
    }
  });
