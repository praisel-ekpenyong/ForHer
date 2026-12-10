import { backend } from "../backend/backend.ts";
import { browserPushRegistrar } from "../push/pushSubscription.ts";
import { db } from "../store/db.ts";
import {
  QUICK_WIPE_STORAGE_KEY,
  clearAllStorageExcept,
  randomDeletionToken,
  type QuickWipeDeps,
  type QuickWipeServer,
} from "./quickWipe.ts";

/**
 * Quick Wipe against the real server and phone (issue #18; the logic is in
 * quickWipe.ts). The RPCs are supabase/migrations/20261216000000_quick_wipe.sql:
 * `delete_my_account` for the online path, and the token pair
 * (`register_account_deletion_token` at sign-in, `redeem_account_deletion`
 * signed out on reconnect) for the offline path. Every call answers false
 * instead of throwing when the server can't be reached, which is exactly
 * the state a wipe from a bad connection is in.
 */
/** Offline, don't even ask the server: the calls would only time out, and Quick Wipe must feel instant with no connection (issue #18). */
function offline(): boolean {
  return typeof navigator !== "undefined" && !navigator.onLine;
}

export const supabaseQuickWipeServer: QuickWipeServer = {
  async currentSession() {
    const { data } = await backend().auth.getSession();
    return data.session ? { userId: data.session.user.id, refreshToken: data.session.refresh_token } : null;
  },

  async deleteMyAccount() {
    if (offline()) return false;
    const result = await backend().rpc("delete_my_account");
    const answer: unknown = result.data;
    return !result.error && answer === true;
  },

  async registerDeletionToken(token) {
    if (offline()) return false;
    const { error } = await backend().rpc("register_account_deletion_token", { p_token: token });
    return !error;
  },

  async revokeDeletionToken(token) {
    if (offline()) return false;
    const result = await backend().rpc("revoke_account_deletion_token", { p_token: token });
    const answer: unknown = result.data;
    return !result.error && answer === true;
  },

  async redeemDeletionToken(token) {
    if (offline()) return false;
    const result = await backend().rpc("redeem_account_deletion", { p_token: token });
    const answer: unknown = result.data;
    return !result.error && answer === true;
  },

  async refreshSession(refreshToken) {
    if (offline()) return null;
    const { data } = await backend().auth.refreshSession({ refresh_token: refreshToken });
    return data.session
      ? { userId: data.session.user.id, refreshToken: data.session.refresh_token }
      : null;
  },
};

/**
 * Wipes the phone itself: every Dexie table (present and future ones —
 * `db.tables` enumerates them), all Cache Storage (the service worker's
 * precaches included), and web storage bar the one slot that holds the
 * pending deletion. Comfort Mode's remembered place and preferences live
 * in Dexie, so her saved clinic and helpful techniques go too; the
 * pending sign-up answers live in session storage and go with it.
 */
async function wipePhone(): Promise<void> {
  await Promise.all(db.tables.map((table) => table.clear())).catch(() => undefined);
  if (typeof caches !== "undefined") {
    const keys = await caches.keys().catch(() => [] as string[]);
    await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
  }
  clearAllStorageExcept(localStorage, QUICK_WIPE_STORAGE_KEY);
  sessionStorage.clear();
}

/** The real Quick Wipe dependencies, ready for quickWipeNow/redeemPendingWipe. Built on call: the browser storage only exists there. */
export function realQuickWipeDeps(): QuickWipeDeps {
  return {
    server: supabaseQuickWipeServer,
    storage: localStorage,
    sessionStorage,
    wipeLocalData: wipePhone,
    unsubscribePush: () => browserPushRegistrar.unsubscribe(),
    signOutLocal: async () => {
      await backend().auth.signOut({ scope: "local" });
    },
    randomToken: randomDeletionToken,
  };
}
