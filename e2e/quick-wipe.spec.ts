import { expect, test } from "./fixtures.ts";
import { authUserGone, rowsReferencing } from "./support/admin.ts";
import { newClient, signedUp } from "./support/accounts.ts";
import { signInEmailTo, untilAnotherCodeCanBeSent } from "./support/mail.ts";
import { phoneSignedInAs } from "./support/signup.ts";

// Quick Wipe (issue #18): offline, the phone is wiped at once — every
// on-phone store, the caches, push unsubscribed, signed out — and the
// server deletion finishes on reconnect. Afterwards no row referencing
// her remains in any User-owned table, and signing in again with the same
// email starts a fresh, empty account.

test.describe.configure({ mode: "serial" });

/** Rows in every store of the on-phone database (`forher`), by store name. */
function phoneStoreCounts(page: import("@playwright/test").Page): Promise<Record<string, number>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, number>>((resolve, reject) => {
        const opening = indexedDB.open("forher");
        opening.onerror = () => { reject(new Error("Could not open the on-phone database")); };
        opening.onsuccess = () => {
          const database = opening.result;
          const names = [...database.objectStoreNames];
          const counts: Record<string, number> = {};
          let pending = names.length;
          if (pending === 0) {
            database.close();
            resolve(counts);
            return;
          }
          for (const name of names) {
            const reading = database.transaction(name).objectStore(name).count();
            reading.onerror = () => { reject(new Error(`Could not count ${name}`)); };
            reading.onsuccess = () => {
              counts[name] = reading.result;
              pending -= 1;
              if (pending === 0) {
                database.close();
                resolve(counts);
              }
            };
          }
        };
      }),
  );
}

test("offline Quick Wipe clears the phone at once; on reconnect her server account and data are gone, and the same email starts fresh", async ({ browser }) => {
  const account = await signedUp("qw-ada", "Adaeze");
  // Her server copy, so the wipe has something to remove there too.
  const seeded = await account.client
    .from("preferences")
    .upsert({ key: "liked-meals", ids: ["moi-moi"], updated_at: new Date().toISOString() }, { onConflict: "user_id,key" });
  expect(seeded.error).toBeNull();

  const page = await phoneSignedInAs(browser, account, 1);
  await page.goto("/account");

  // Something on the phone in the stores sync writes to, caches aside.
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open("forher");
      opening.onerror = () => { reject(new Error("open failed")); };
      opening.onsuccess = () => { resolve(opening.result); };
    });
    const put = (store: string, value: unknown) =>
      new Promise<void>((resolve, reject) => {
        const request = database.transaction(store, "readwrite").objectStore(store).put(value);
        request.onerror = () => { reject(new Error(`put ${store} failed`)); };
        request.onsuccess = () => { resolve(); };
      });
    await put("preferences", { key: "liked-meals", value: { ids: ["moi-moi"] } });
    await put("logs", { id: "qw-log", date: "2026-12-10", flow: "heavy" });
    await put("syncState", { id: "logs", userId: "someone", cursor: null });
    database.close();
  });

  await page.getByRole("button", { name: "Quick Wipe" }).first().click();
  await expect(page.getByText("Backups are cleared within 7 days.")).toBeVisible();
  await expect(page.getByText("Messages you already sent to your Support Circle can't be unsent.")).toBeVisible();

  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Yes, wipe everything" }).click();

  // The phone is hers no longer, immediately, with no connection.
  await expect(page.getByText("This phone is wiped. We'll finish deleting your account on the server when you're back online.")).toBeVisible({ timeout: 30_000 });
  const pushCalls = await page.evaluate(() => [...(window.__FORHER_E2E__?.pushCalls ?? [])]);
  expect(pushCalls).toContain("unsubscribe");
  const counts = await phoneStoreCounts(page);
  for (const [store, count] of Object.entries(counts)) {
    expect(count, `on-phone store ${store}`).toBe(0);
  }
  const stored = await page.evaluate(() => ({
    keys: Object.keys(localStorage),
    pending: localStorage.getItem("forher.quickWipe"),
  }));
  expect(stored.keys).toEqual(["forher.quickWipe"]);
  expect(JSON.parse(stored.pending ?? "{}")).toMatchObject({ userId: account.userId, pending: true });
  expect(await authUserGone(account.userId)).toBe(false);

  // Back online: the pending deletion runs at the next sync (app open).
  await page.context().setOffline(false);
  await page.reload();
  await expect.poll(() => authUserGone(account.userId), { timeout: 30_000 }).toBe(true);
  await expect.poll(async () => Object.values(await rowsReferencing(account.userId))).toEqual(
    expect.arrayContaining([0]),
  );
  const remaining = await rowsReferencing(account.userId);
  for (const [table, count] of Object.entries(remaining)) {
    expect(count, `rows left in ${table}`).toBe(0);
  }

  // The same email starts a fresh, empty account.
  await untilAnotherCodeCanBeSent(account.email);
  const fresh = newClient();
  const asked = await fresh.auth.signInWithOtp({
    email: account.email,
    options: { shouldCreateUser: true },
  });
  expect(asked.error).toBeNull();
  const { code } = await signInEmailTo(account.email, 2);
  const verified = await fresh.auth.verifyOtp({ email: account.email, token: code, type: "email" });
  expect(verified.error).toBeNull();
  expect(verified.data.user?.id).not.toBe(account.userId);
  const completed = await fresh.rpc("complete_signup", {
    name: "Adaeze Again",
    born_on: "1996-03-14",
    consent: "2026-12-10",
  });
  expect(completed.error).toBeNull();
  const newId = verified.data.user?.id ?? "";
  for (const table of ["preferences", "circle_members", "logs", "custom_symptoms", "support_requests", "acknowledgements"] as const) {
    const { data, error } = await fresh.from(table).select("user_id");
    expect(error).toBeNull();
    expect(data, `fresh account rows in ${table}`).toEqual([]);
  }
  expect(newId).toBeTruthy();
});
