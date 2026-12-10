import { expect, type Page } from "@playwright/test";
import type { ListKey } from "../../src/preferences/lists.ts";

/** Her list as this phone has stored it (src/preferences/lists.ts), in no particular order. */
async function storedList(page: Page, key: ListKey): Promise<string[]> {
  return page.evaluate(
    (listKey) =>
      new Promise<string[]>((resolve, reject) => {
        const opening = indexedDB.open("forher");
        opening.onerror = () => { reject(new Error("Could not open the on-phone database")); };
        opening.onsuccess = () => {
          const database = opening.result;
          const reading = database.transaction("preferences").objectStore("preferences").get(listKey);
          reading.onerror = () => { reject(new Error("Could not read the list")); };
          reading.onsuccess = () => {
            const stored = reading.result as { value: { ids: string[] } } | undefined;
            database.close();
            resolve([...(stored?.value.ids ?? [])].sort());
          };
        };
      }),
    key,
  );
}

/**
 * Waits until her list is saved. The screen shows a change before it is
 * saved, so reloading as soon as it looks right can lose it.
 */
export async function expectStoredList(page: Page, key: ListKey, ids: readonly string[]): Promise<void> {
  await expect.poll(() => storedList(page, key)).toEqual([...ids].sort());
}
