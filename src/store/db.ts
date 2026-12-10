import { Dexie, type EntityTable } from "dexie";
import type { CircleMember, CircleMemberDetails } from "../circle/circleMembers.ts";
import type { Log, LogFlow } from "../logs/logs.ts";
import type { ListKey } from "../preferences/lists.ts";

/**
 * ForHer's on-phone database (spec, module 2). It holds local preferences,
 * the outbox of preference changes waiting to sync, and where sync got to;
 * her Circle Members, with their own outbox; and her Logs (period days),
 * with theirs.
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
  id: "preferences" | "circle-members" | "logs";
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
};

db.version(1).stores({ preferences: "key" });
db.version(2).stores({ preferences: "key", outbox: "key", syncState: "id" });
db.version(3).stores({ preferences: "key", outbox: "key", syncState: "id", circleMembers: "id", circleOutbox: "id" });
db.version(4).stores({
  preferences: "key",
  outbox: "key",
  syncState: "id",
  circleMembers: "id",
  circleOutbox: "id",
  logs: "id, date",
  logOutbox: "date",
});
