import { Dexie, type EntityTable } from "dexie";
import type { ListKey } from "../preferences/lists.ts";

/**
 * ForHer's on-phone database (spec, module 2). It holds local preferences,
 * the outbox of preference changes waiting to sync, and where sync got to.
 * Logs and Circle Members join it later.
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

/** How far sync has pulled, for one account: the newest server time seen. */
export interface SyncState {
  id: "preferences";
  userId: string;
  cursor: string | null;
}

export const db = new Dexie("forher") as Dexie & {
  preferences: EntityTable<Preference, "key">;
  outbox: EntityTable<OutboxEntry, "key">;
  syncState: EntityTable<SyncState, "id">;
};

db.version(1).stores({ preferences: "key" });
db.version(2).stores({ preferences: "key", outbox: "key", syncState: "id" });
