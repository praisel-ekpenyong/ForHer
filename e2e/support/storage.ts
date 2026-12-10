import type { Page } from "@playwright/test";

/**
 * Waits until what she just changed is on the phone, so a reload can't cut the
 * write off. IndexedDB runs this transaction after any already waiting on the
 * same stores.
 */
export async function savedOnPhone(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("forher");
    open.onerror = () => { reject(new Error("Couldn't open the phone's database")); };
    open.onsuccess = () => {
      const transaction = open.result.transaction(["preferences", "outbox"], "readwrite");
      transaction.oncomplete = () => { open.result.close(); resolve(); };
      transaction.onabort = () => { reject(new Error("The phone's database didn't answer")); };
    };
  }));
}
