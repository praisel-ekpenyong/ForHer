import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { z } from "zod";
import { db } from "../store/db.ts";

/**
 * Her preference lists that sync to the server (spec, data model,
 * "Preferences"): the meals she likes and the essentials she uses (#15).
 * Each is a list of ids, written on this phone first; every change also goes
 * to the outbox for src/sync to push.
 */
export const LIST_KEYS = ["liked-meals", "essentials"] as const;
export type ListKey = (typeof LIST_KEYS)[number];

export function isListKey(key: string): key is ListKey {
  return (LIST_KEYS as readonly string[]).includes(key);
}

const StoredList = z.object({ ids: z.array(z.string()) });

function idsIn(value: unknown): string[] {
  const parsed = StoredList.safeParse(value);
  return parsed.success ? parsed.data.ids : [];
}

export async function loadList(key: ListKey): Promise<string[]> {
  return idsIn((await db.preferences.get(key))?.value);
}

/** Fires after each change she makes, so sync can push it. */
export const localChanges = new EventTarget();

/** Adds `id` to her list, or takes it off. `now` is when she made the change. */
export async function setListed(key: ListKey, id: string, listed: boolean, now: Date): Promise<void> {
  await db.transaction("rw", db.preferences, db.outbox, async () => {
    const others = (await loadList(key)).filter((existing) => existing !== id);
    const ids = listed ? [...others, id] : others;
    const updatedAt = now.toISOString();
    await db.preferences.put({ key, value: { ids }, updatedAt });
    await db.outbox.put({ key, ids, updatedAt });
  });
  localChanges.dispatchEvent(new Event("change"));
}

export interface LiveList {
  /** Undefined until storage answers. */
  ids: string[] | undefined;
  /** Shows the change at once, then saves it. `now` is when she made it. */
  setListed(id: string, listed: boolean, now: Date): void;
}

/** Her list, kept current as she or sync changes it. */
export function useList(key: ListKey): LiveList {
  const [ids, setIds] = useState<string[]>();
  useEffect(() => {
    const subscription = liveQuery(() => loadList(key)).subscribe({
      next: setIds,
      error: () => { setIds([]); },
    });
    return () => { subscription.unsubscribe(); };
  }, [key]);
  return {
    ids,
    setListed: (id, listed, now) => {
      setIds((current = []) => [...current.filter((existing) => existing !== id), ...(listed ? [id] : [])]);
      void setListed(key, id, listed, now);
    },
  };
}
