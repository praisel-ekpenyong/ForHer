/**
 * App Lock (GLOSSARY; issue #14): a PIN that protects her history and Logs.
 * Comfort Mode, onboarding and the Acknowledgement page are never locked.
 * The PIN itself is checked on the server (supabaseAppLockServer.ts); this
 * module is the on-phone state machine around it, driven by a Clock so
 * tests can control the re-lock timeout.
 */

/** A PIN is 4–6 digits. The server enforces the same rule. */
export function isValidPin(pin: string): boolean {
  return /^[0-9]{4,6}$/.test(pin);
}

/**
 * Routes App Lock never protects (spec, module 7): Comfort Mode, onboarding
 * and the future Acknowledgement page. Comfort Setup is protected: it is
 * done when calm, like the rest of her account.
 */
// "/auth/google" must match GOOGLE_RETURN_PATH in src/account/google.ts.
const UNPROTECTED_EXACT = new Set(["/comfort", "/auth/google", "/signup", "/signin", "/finish"]);

export function isProtectedPath(path: string): boolean {
  const normalized = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  if (UNPROTECTED_EXACT.has(normalized)) return false;
  if (normalized === "/acknowledgement" || normalized.startsWith("/acknowledgement/")) return false;
  // The Acknowledgement page a Circle Member opens from a Support Request
  // message (issue #12) lives at /on-it/<token> — the link issue #11
  // sends — so it is never protected either, whoever is signed in.
  if (normalized === "/on-it" || normalized.startsWith("/on-it/")) return false;
  return true;
}

/** Failed PIN tries before the server locks her out. The server enforces it. */
export const MAX_PIN_ATTEMPTS = 5;
/** How long a lockout lasts, in minutes. The server enforces it. */
export const PIN_LOCKOUT_MINUTES = 15;
/** Time in the background after which a PIN-set app requires the PIN again. */
export const RELOCK_TIMEOUT_MS = 2 * 60_000;

export type AppLockFailure =
  | "invalid-pin"
  | "wrong-pin"
  | "locked"
  | "pin-already-set"
  | "no-pin"
  | "offline"
  | "unknown";

export type AppLockOutcome =
  | { ok: true }
  | { ok: false; failure: AppLockFailure; attemptsRemaining?: number; lockedUntil?: string | null };

export interface AppLockStatusInfo {
  hasPin: boolean;
  /** Whether this device has entered the PIN before (server-side record). */
  deviceKnown: boolean;
  /** Whether this sign-in session already holds a server unlock grant. */
  unlocked: boolean;
  locked: boolean;
  lockedUntil: string | null;
  attemptsRemaining: number;
}

/** The server, as App Lock sees it: Supabase in the app, a fake in tests. */
export interface AppLockServer {
  status(deviceId: string): Promise<AppLockStatusInfo>;
  verify(deviceId: string, pin: string): Promise<AppLockOutcome>;
  setPin(deviceId: string, pin: string): Promise<AppLockOutcome>;
  changePin(deviceId: string, currentPin: string, newPin: string): Promise<AppLockOutcome>;
  removePin(deviceId: string, currentPin: string): Promise<AppLockOutcome>;
}

export interface AppLockState {
  /** Undefined until the server (or the on-phone cache) has been asked. */
  hasPin: boolean | undefined;
  unlocked: boolean;
  attemptsRemaining: number | null;
  lockedUntil: string | null;
}

export interface AppLockManager {
  getState(): AppLockState;
  subscribe(listener: () => void): () => void;
  needsPin(path: string): boolean;
  refresh(): Promise<void>;
  unlock(pin: string): Promise<AppLockOutcome>;
  setPin(pin: string): Promise<AppLockOutcome>;
  changePin(currentPin: string, newPin: string): Promise<AppLockOutcome>;
  removePin(currentPin: string): Promise<AppLockOutcome>;
  backgrounded(): void;
  foregrounded(): void;
  signedOut(): void;
}

export function createAppLockManager(options: {
  clock: { now(): Date };
  server: AppLockServer;
  deviceId: string;
  relockTimeoutMs?: number;
  /** Last known has-PIN answer, cached on the phone so a restart locks at once. */
  initialHasPin?: boolean;
  onHasPinKnown?: (hasPin: boolean) => void;
}): AppLockManager {
  const relockTimeoutMs = options.relockTimeoutMs ?? RELOCK_TIMEOUT_MS;
  let state: AppLockState = {
    hasPin: options.initialHasPin,
    unlocked: options.initialHasPin === false,
    attemptsRemaining: null,
    lockedUntil: null,
  };
  let hiddenAt: number | null = null;
  const listeners = new Set<() => void>();

  const set = (next: Partial<AppLockState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => { listener(); });
  };
  const known = (hasPin: boolean) => options.onHasPinKnown?.(hasPin);

  /** What a server answer about her PIN changes; failures never unlock. */
  const apply = (outcome: AppLockOutcome, hasPinAfter: boolean): AppLockOutcome => {
    if (outcome.ok) {
      known(hasPinAfter);
      set({ hasPin: hasPinAfter, unlocked: true, attemptsRemaining: MAX_PIN_ATTEMPTS, lockedUntil: null });
      return outcome;
    }
    set({
      attemptsRemaining: outcome.attemptsRemaining ?? state.attemptsRemaining,
      lockedUntil: outcome.lockedUntil ?? state.lockedUntil,
    });
    return outcome;
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    // Unknown (not yet asked) never blocks Comfort Mode or onboarding, and
    // the provider shows a checking screen on protected routes until the
    // first answer lands, so a known PIN never flashes through unlocked.
    needsPin: (path) => state.hasPin === true && !state.unlocked && isProtectedPath(path),

    async refresh() {
      try {
        const status = await options.server.status(options.deviceId);
        known(status.hasPin);
        set({
          hasPin: status.hasPin,
          unlocked: status.hasPin ? state.unlocked : true,
          attemptsRemaining: status.attemptsRemaining,
          lockedUntil: status.lockedUntil,
        });
      } catch {
        // Offline and never asked: don't lock her out of the local app. The
        // server still refuses her Logs until the PIN unlock lands, because
        // a fresh sign-in session holds no unlock grant.
        if (state.hasPin === undefined) set({ hasPin: false, unlocked: true });
      }
    },

    async unlock(pin) {
      if (!isValidPin(pin)) {
        return state.attemptsRemaining === null
          ? { ok: false, failure: "invalid-pin" as const }
          : { ok: false, failure: "invalid-pin" as const, attemptsRemaining: state.attemptsRemaining };
      }
      const outcome = await options.server.verify(options.deviceId, pin).catch(
        (): AppLockOutcome => ({ ok: false, failure: "offline" }),
      );
      return apply(outcome, true);
    },

    async setPin(pin) {
      if (!isValidPin(pin)) return { ok: false, failure: "invalid-pin" };
      const outcome = await options.server.setPin(options.deviceId, pin).catch(
        (): AppLockOutcome => ({ ok: false, failure: "offline" }),
      );
      return apply(outcome, true);
    },

    async changePin(currentPin, newPin) {
      if (!isValidPin(currentPin) || !isValidPin(newPin)) return { ok: false, failure: "invalid-pin" };
      const outcome = await options.server.changePin(options.deviceId, currentPin, newPin).catch(
        (): AppLockOutcome => ({ ok: false, failure: "offline" }),
      );
      return apply(outcome, true);
    },

    async removePin(currentPin) {
      if (!isValidPin(currentPin)) return { ok: false, failure: "invalid-pin" };
      const outcome = await options.server.removePin(options.deviceId, currentPin).catch(
        (): AppLockOutcome => ({ ok: false, failure: "offline" }),
      );
      return apply(outcome, false);
    },

    backgrounded() {
      hiddenAt = options.clock.now().getTime();
    },

    foregrounded() {
      if (hiddenAt === null) return;
      const awayMs = options.clock.now().getTime() - hiddenAt;
      hiddenAt = null;
      if (state.hasPin && awayMs >= relockTimeoutMs && state.unlocked) set({ unlocked: false });
    },

    signedOut() {
      hiddenAt = null;
      set({ hasPin: undefined, unlocked: false, attemptsRemaining: null, lockedUntil: null });
    },
  };
}
