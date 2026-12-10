import { expect, type Page } from "@playwright/test";
import type { ListKey } from "../../src/preferences/lists.ts";
import type { SupportRequestKind } from "../../src/support-requests/composer.ts";

/** The value this phone has stored under `key` in its preferences table (src/store/db.ts). */
async function storedPreference(page: Page, key: string): Promise<unknown> {
  return page.evaluate(
    (preferenceKey) =>
      new Promise<unknown>((resolve, reject) => {
        const opening = indexedDB.open("forher");
        opening.onerror = () => { reject(new Error("Could not open the on-phone database")); };
        opening.onsuccess = () => {
          const database = opening.result;
          const reading = database.transaction("preferences").objectStore("preferences").get(preferenceKey);
          reading.onerror = () => { reject(new Error("Could not read the preference")); };
          reading.onsuccess = () => {
            const stored = reading.result as { value: unknown } | undefined;
            database.close();
            resolve(stored?.value);
          };
        };
      }),
    key,
  );
}

/** Her list as this phone has stored it (src/preferences/lists.ts), in no particular order. */
async function storedList(page: Page, key: ListKey): Promise<string[]> {
  const value = (await storedPreference(page, key)) as { ids: string[] } | undefined;
  return [...(value?.ids ?? [])].sort();
}

/**
 * Waits until her list is saved. The screen shows a change before it is
 * saved, so reloading as soon as it looks right can lose it.
 */
export async function expectStoredList(page: Page, key: ListKey, ids: readonly string[]): Promise<void> {
  await expect.poll(() => storedList(page, key)).toEqual([...ids].sort());
}

/**
 * Waits until the Support Request kinds she chose in Comfort Mode setup are
 * saved (src/comfort/preferences.ts). Like her lists, setup shows the change
 * before it is saved.
 */
export async function expectStoredSupportRequestKinds(page: Page, kinds: readonly SupportRequestKind[]): Promise<void> {
  await expect
    .poll(async () => {
      const value = (await storedPreference(page, "comfort")) as { supportRequestKinds?: string[] } | undefined;
      return [...(value?.supportRequestKinds ?? [])].sort();
    })
    .toEqual([...kinds].sort());
}
