/**
 * Whether ForHer shows her protected screens, and if not, why (ADR-0009).
 * Pure, so every rule is tested on its own (decision.test.ts). Anything it
 * cannot be sure of keeps the app locked: only a fresh answer from the
 * server opens it for someone signed in.
 */

/** How long ForHer may sit in the background before it locks again. */
export const RELOCK_AFTER_MS = 60_000;

/** What the server said about this session's lock, this time the app asked. */
export interface ServerLockStatus {
  pinSet: boolean;
  sessionTrusted: boolean;
  /** Seconds before another PIN attempt is checked. */
  retryAfterSeconds: number;
}

export interface LockInputs {
  /** False in builds without a server (PR previews), which have no accounts. */
  backendConfigured: boolean;
  /** Who is signed in on this phone: undefined while checking, null if no one. */
  userId: string | null | undefined;
  /** Accounts whose data this phone holds, from sync's records. Undefined while reading them. */
  dataOwners: readonly string[] | undefined;
  /** The server's answer for this session: undefined while asking, "unreachable" if it couldn't be asked. */
  server: ServerLockStatus | "unreachable" | undefined;
  /** Whether she entered her PIN since the app last started or locked. */
  unlockedWithPin: boolean;
}

export type LockState =
  | { kind: "open" }
  /** Still finding out. Nothing protected is shown meanwhile. */
  | { kind: "checking" }
  /** Signed out, with someone's data still on this phone. */
  | { kind: "signed-out" }
  /** Signed in, but the server can't be asked. */
  | { kind: "offline" }
  /** Her PIN is needed: a new session, or after the app locked again. */
  | { kind: "pin"; newSession: boolean; retryAfterSeconds: number };

export function decideLock(inputs: LockInputs): LockState {
  if (!inputs.backendConfigured) return { kind: "open" };
  if (inputs.userId === undefined || inputs.dataOwners === undefined) return { kind: "checking" };

  if (inputs.userId === null) {
    // Data an account left on this phone stays locked until it signs in again.
    return inputs.dataOwners.length > 0 ? { kind: "signed-out" } : { kind: "open" };
  }

  // Another account's data is still here until sync forgets it.
  const signedIn = inputs.userId;
  if (inputs.dataOwners.some((owner) => owner !== signedIn)) return { kind: "checking" };

  if (inputs.server === undefined) return { kind: "checking" };
  if (inputs.server === "unreachable") return { kind: "offline" };
  if (!inputs.server.pinSet) return { kind: "open" };
  if (!inputs.server.sessionTrusted) {
    return { kind: "pin", newSession: true, retryAfterSeconds: inputs.server.retryAfterSeconds };
  }
  if (!inputs.unlockedWithPin) {
    return { kind: "pin", newSession: false, retryAfterSeconds: inputs.server.retryAfterSeconds };
  }
  return { kind: "open" };
}

/**
 * Whether the app must lock again after being in the background since
 * `hiddenAt`. A clock that went backwards locks too.
 */
export function shouldRelock(hiddenAt: number | null, now: number): boolean {
  if (hiddenAt === null) return false;
  return now - hiddenAt >= RELOCK_AFTER_MS || now < hiddenAt;
}

/**
 * Whether sync may push or pull her history (Logs, #5) in this session: only
 * when the server says she has no PIN or has entered it here. Her outbox waits
 * otherwise, and nothing on the phone is deleted because of it.
 */
export function historySyncAllowed(server: ServerLockStatus | "unreachable" | undefined): boolean {
  return typeof server === "object" && (!server.pinSet || server.sessionTrusted);
}
