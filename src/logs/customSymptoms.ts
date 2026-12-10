import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { db } from "../store/db.ts";
import { editTime, localChanges } from "../store/localChanges.ts";
import { oneLineName } from "../text/oneLineName.ts";

/**
 * Her own symptoms, beyond the preset list (issue #7). Written here first;
 * every change also goes to the custom symptom outbox for src/sync to push,
 * so her custom symptoms follow her to a new phone. Removing one stops it
 * being offered for new Logs; Logs she already recorded keep its id.
 */
export interface CustomSymptom {
  /** Made on the phone that created it, so it is the same on every phone. */
  id: string;
  name: string;
  updatedAt: string;
}

/** Longest custom symptom name, in characters (the database agrees). */
export const CUSTOM_SYMPTOM_NAME_MAX = 60;

/** Her custom symptom name as stored, or null if it can't be used. */
export function customSymptomNameFrom(typed: string): string | null {
  return oneLineName(typed, CUSTOM_SYMPTOM_NAME_MAX);
}

const byName = (a: CustomSymptom, b: CustomSymptom) => a.name.localeCompare(b.name);

export async function loadCustomSymptoms(): Promise<CustomSymptom[]> {
  return (await db.customSymptoms.toArray()).sort(byName);
}

/** Creates one of her custom symptoms and returns its id. `now` is when she made it. */
export async function createCustomSymptom(name: string, now: Date): Promise<string> {
  const storedName = customSymptomNameFrom(name);
  if (storedName === null) throw new Error(`Invalid custom symptom name: ${name}`);
  const id = crypto.randomUUID();
  const updatedAt = editTime(now, undefined);
  await db.transaction("rw", db.customSymptoms, db.customSymptomOutbox, async () => {
    await db.customSymptoms.put({ id, name: storedName, updatedAt });
    await db.customSymptomOutbox.put({ id, name: storedName, updatedAt });
  });
  localChanges.dispatchEvent(new Event("change"));
  return id;
}

/** Renames one of her custom symptoms. `now` is when she made the change. */
export async function renameCustomSymptom(id: string, name: string, now: Date): Promise<void> {
  const storedName = customSymptomNameFrom(name);
  if (storedName === null) throw new Error(`Invalid custom symptom name: ${name}`);
  await db.transaction("rw", db.customSymptoms, db.customSymptomOutbox, async () => {
    const stored = await db.customSymptoms.get(id);
    const updatedAt = editTime(now, stored?.updatedAt);
    await db.customSymptoms.put({ id, name: storedName, updatedAt });
    await db.customSymptomOutbox.put({ id, name: storedName, updatedAt });
  });
  localChanges.dispatchEvent(new Event("change"));
}

/** Removes one of her custom symptoms. `now` is when she did it. */
export async function removeCustomSymptom(id: string, now: Date): Promise<void> {
  await db.transaction("rw", db.customSymptoms, db.customSymptomOutbox, async () => {
    const stored = await db.customSymptoms.get(id);
    await db.customSymptoms.delete(id);
    await db.customSymptomOutbox.put({ id, name: null, updatedAt: editTime(now, stored?.updatedAt) });
  });
  localChanges.dispatchEvent(new Event("change"));
}

/** Her custom symptoms, kept current as she or sync changes them; undefined until storage answers. */
export function useCustomSymptoms(): CustomSymptom[] | undefined {
  const [symptoms, setSymptoms] = useState<CustomSymptom[]>();
  useEffect(() => {
    const subscription = liveQuery(loadCustomSymptoms).subscribe({
      next: setSymptoms,
      error: () => { setSymptoms([]); },
    });
    return () => { subscription.unsubscribe(); };
  }, []);
  return symptoms;
}
