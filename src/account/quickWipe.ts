import { z } from "zod";

/**
 * Quick Wipe (issue #18; GLOSSARY: "the User's one-step deletion of all her
 * ForHer data, from her phone and the server").
 *
 * The phone is wiped at once, online or off: every Dexie table, the service
 * worker caches, her push subscription, her sign-in, and everything in
 * web storage except one small record. That record is the pending deletion,
 * and it is the only thing that survives the wipe:
 *
 * - `token`: a random token minted at sign-in and registered with the server
 *   by hash (`register_account_deletion_token`). It rides along in normal
 *   use as a standing capability, is revoked at normal sign-out, and at wipe
 *   time becomes the pending deletion: anonymous redemption by token
 *   (`redeem_account_deletion`) deletes exactly the account it was minted
 *   for, whoever is signed in on the phone when it runs.
 * - `refreshToken`: a fallback, captured from her session at wipe time for
 *   the case where no token was ever minted (for example a session restored
 *   offline). Redeeming by refresh token is only attempted when nobody, or
 *   she herself, is signed in, and only proceeds when the refreshed session
 *   is hers — never another account's.
 *
 * Redemption is attempted on the next sync (app open, back online, signed
 * in), which is before any sync for her account could pull her old server
 * rows back onto the wiped phone: sync for her account is blocked while a
 * pending deletion for her remains unredeemed. A different account signing
 * in on the same phone is untouched: redemption targets the record's
 * account by token, and her local data was already wiped at wipe time.
 *
 * The server side is supabase/migrations/20261216000000_quick_wipe.sql; the
 * real dependencies are assembled in supabaseQuickWipeServer.ts. Tests fake
 * the server, storage and the local wipe (see quickWipe.test.ts).
 */

export const QUICK_WIPE_STORAGE_KEY = "forher.quickWipe";

/**
 * True from just after her pilot event is recorded until her wipe finishes
 * (see `quickWipeNow`). While it is, sync must not claim her account (see
 * `userIdToSync` in supabaseServer.ts): a domain that claimed her sync-state
 * row after the phone was cleared would leave App Lock thinking a deleted
 * account's data is still here, locked signed-out for ever.
 */
let wipeInProgress = false;

export function isWipeInProgress(): boolean {
  return wipeInProgress;
}

const QuickWipeRecord = z.object({
  userId: z.string().min(1),
  token: z.string().min(1).optional(),
  refreshToken: z.string().min(1).optional(),
  pending: z.boolean().default(false),
});

export type QuickWipeRecord = z.infer<typeof QuickWipeRecord>;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type EnumerableStorage = StorageLike & Pick<Storage, "key" | "length">;

/** The server side of Quick Wipe. Every method answers false (never throws) when the server can't be reached or refuses. */
export interface QuickWipeServer {
  currentSession(): Promise<{ userId: string; refreshToken: string } | null>;
  /** Deletes the signed-in account now (`delete_my_account`). */
  deleteMyAccount(): Promise<boolean>;
  /** Registers a deletion token for the signed-in account, by hash on the server. */
  registerDeletionToken(token: string): Promise<boolean>;
  /** Removes a previously registered token (normal sign-out). */
  revokeDeletionToken(token: string): Promise<boolean>;
  /** Deletes the account a token was minted for, signed out or not. */
  redeemDeletionToken(token: string): Promise<boolean>;
  /** Exchanges a stored refresh token for a session, for the fallback path. Null when it no longer works. */
  refreshSession(refreshToken: string): Promise<{ userId: string; refreshToken: string } | null>;
}

export interface QuickWipeDeps {
  server: QuickWipeServer;
  /** localStorage: the quick-wipe record lives here, outside Dexie, so it survives the wipe. */
  storage: StorageLike;
  sessionStorage: StorageLike & { clear(): void };
  /** Clears every Dexie table, Cache Storage, and web storage (keeping the record). */
  wipeLocalData(): Promise<void>;
  /** Drops this browser's push subscription. Best effort. */
  unsubscribePush(): Promise<void>;
  /** Signs out on this phone only, without asking the server (works offline). */
  signOutLocal(): Promise<void>;
  randomToken(): string;
  /**
   * Records the pilot `quick-wipe` event (issue #20) before deletion.
   * Best-effort and optional: the event is then removed with everything
   * else her Quick Wipe deletes, exactly as the ticket requires — it is
   * recorded (and pushed when she is online) so the wipe is emitted like
   * every listed event, never kept. A failure here never breaks the wipe.
   */
  recordQuickWipeEvent?: () => Promise<void>;
}

export function loadQuickWipeRecord(storage: StorageLike): QuickWipeRecord | null {
  const kept = storage.getItem(QUICK_WIPE_STORAGE_KEY);
  if (kept === null) return null;
  try {
    const parsed = QuickWipeRecord.safeParse(JSON.parse(kept));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveQuickWipeRecord(storage: StorageLike, record: QuickWipeRecord): void {
  storage.setItem(QUICK_WIPE_STORAGE_KEY, JSON.stringify(record));
}

export function forgetQuickWipeRecord(storage: StorageLike): void {
  storage.removeItem(QUICK_WIPE_STORAGE_KEY);
}

/** Removes every key in storage except `keepKey` — the wipe leaves only the pending deletion behind. */
export function clearAllStorageExcept(storage: EnumerableStorage, keepKey: string): void {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key !== null && key !== keepKey) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}

async function quietly(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch {
    // Best effort by design.
  }
}

/**
 * Mints her standing deletion token if she has none for this sign-in.
 * Called when a session is established (background.ts): reuses the token
 * already kept on this phone, keeps it when the server can't be reached,
 * and never touches a pending deletion.
 */
export async function ensureDeletionCredential(deps: QuickWipeDeps): Promise<boolean> {
  const session = await deps.server.currentSession().catch(() => null);
  if (!session) return false;
  const record = loadQuickWipeRecord(deps.storage);
  if (record?.pending) return false;
  if (record && record.userId === session.userId && record.token) return true;
  const token = deps.randomToken();
  const registered = await deps.server.registerDeletionToken(token).catch(() => false);
  if (!registered) return record?.userId === session.userId && Boolean(record.token);
  saveQuickWipeRecord(deps.storage, { userId: session.userId, token, pending: false });
  return true;
}

/**
 * Forgets the standing credential at normal sign-out (revoking it on the
 * server when reachable), so the token cannot outlive the sign-in that
 * minted it. A pending deletion is never revoked this way.
 */
export async function forgetDeletionCredential(deps: QuickWipeDeps): Promise<void> {
  const record = loadQuickWipeRecord(deps.storage);
  if (!record || record.pending) return;
  const token = record.token;
  if (token) await quietly(() => deps.server.revokeDeletionToken(token));
  forgetQuickWipeRecord(deps.storage);
}

export type RedeemOutcome = "gone" | "pending" | "none";

async function finishRedeem(deps: QuickWipeDeps, record: QuickWipeRecord): Promise<RedeemOutcome> {
  forgetQuickWipeRecord(deps.storage);
  const session = await deps.server.currentSession().catch(() => null);
  if (session?.userId === record.userId) await quietly(() => deps.signOutLocal());
  return "gone";
}

/**
 * Runs a pending server deletion now, if one is kept on this phone.
 * By token when she has one; otherwise by her stored refresh token, but
 * only when the refreshed session is hers and nobody else is signed in
 * over it. "pending" when it could not run yet (still offline): the record
 * stays, and the next sync tries again.
 */
export async function redeemPendingWipe(deps: QuickWipeDeps): Promise<RedeemOutcome> {
  const record = loadQuickWipeRecord(deps.storage);
  if (!record?.pending) return "none";

  if (record.token && (await deps.server.redeemDeletionToken(record.token).catch(() => false))) {
    return finishRedeem(deps, record);
  }

  if (record.refreshToken) {
    const session = await deps.server.currentSession().catch(() => null);
    // Never hijack another account's session to redeem hers.
    if (!session || session.userId === record.userId) {
      const refreshed = await deps.server.refreshSession(record.refreshToken).catch(() => null);
      if (refreshed?.userId === record.userId) {
        if (await deps.server.deleteMyAccount().catch(() => false)) {
          return finishRedeem(deps, record);
        }
        // The refresh token rotated: keep the new one for the next try.
        saveQuickWipeRecord(deps.storage, { ...record, refreshToken: refreshed.refreshToken });
      }
    }
  }

  return "pending";
}

/**
 * For background sync: redeems a pending deletion first, and reports whether
 * sync must not run for the account signed in on this phone. That is the
 * case only while her own pending deletion is unredeemed — syncing her
 * would pull her server rows back onto the wiped phone. Another account's
 * sync is never blocked.
 */
export async function prepareSyncForQuickWipe(deps: QuickWipeDeps): Promise<boolean> {
  const outcome = await redeemPendingWipe(deps);
  if (outcome !== "pending") return false;
  const record = loadQuickWipeRecord(deps.storage);
  if (!record) return false;
  const session = await deps.server.currentSession().catch(() => null);
  return session?.userId === record.userId;
}

export type QuickWipeOutcome = "deleted" | "pending";

/**
 * Quick Wipe, now (issue #18). The server deletion runs first when she is
 * online and signed in; otherwise a pending deletion is kept on this phone
 * and runs at the next sync. Either way the phone is wiped immediately:
 * Dexie, caches and web storage (bar the pending record), push
 * unsubscribed, signed out locally.
 */
export async function quickWipeNow(deps: QuickWipeDeps): Promise<QuickWipeOutcome> {
  try {
    return await runQuickWipeNow(deps);
  } finally {
    wipeInProgress = false;
  }
}

async function runQuickWipeNow(deps: QuickWipeDeps): Promise<QuickWipeOutcome> {
  // The pilot quick-wipe event first (issue #20): recorded and, when online,
  // pushed before her account — events included — is deleted below.
  await deps.recordQuickWipeEvent?.().catch(() => undefined);
  // Her event is pushed by now, so sync may stop claiming her account: the
  // deletion and the phone wipe below must not be followed by a sync domain
  // recreating her sync-state row on the cleared phone.
  wipeInProgress = true;
  const session = await deps.server.currentSession().catch(() => null);
  const record = loadQuickWipeRecord(deps.storage);
  const token = session && record?.userId === session.userId ? record.token : undefined;

  let serverDeleted = false;
  if (session) serverDeleted = await deps.server.deleteMyAccount().catch(() => false);

  if (!serverDeleted) {
    const pending: QuickWipeRecord = {
      userId: session?.userId ?? record?.userId ?? "",
      pending: true,
      ...(token ? { token } : {}),
      ...(session ? { refreshToken: session.refreshToken } : {}),
    };
    // Kept before the wipe, in the one storage slot the wipe spares.
    if (pending.userId) saveQuickWipeRecord(deps.storage, pending);
    else forgetQuickWipeRecord(deps.storage);
  } else {
    forgetQuickWipeRecord(deps.storage);
  }

  await deps.wipeLocalData().catch(() => undefined);
  await quietly(() => deps.unsubscribePush());
  await quietly(() => deps.signOutLocal());

  // The connection may have come back mid-wipe: finish now if we can.
  if (!serverDeleted) {
    const outcome: RedeemOutcome = await redeemPendingWipe(deps).catch(() => "pending");
    if (outcome === "gone") serverDeleted = true;
  }

  return serverDeleted ? "deleted" : "pending";
}

/** A 256-bit random token, base64url. The server only ever stores its hash. */
export function randomDeletionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
