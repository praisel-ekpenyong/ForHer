import { Dexie, type EntityTable } from "dexie";

/**
 * ForHer's on-phone database (spec, module 2). For now it holds only local
 * preferences; Logs, Circle Members and the sync outbox join it later.
 */
export interface Preference {
  key: string;
  value: unknown;
}

export const db = new Dexie("forher") as Dexie & {
  preferences: EntityTable<Preference, "key">;
};

db.version(1).stores({ preferences: "key" });
