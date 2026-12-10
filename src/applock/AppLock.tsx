import { Link, useLocation } from "@tanstack/react-router";
import { createContext, use, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode, type SubmitEvent } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useSignedIn } from "../account/account.ts";
import { useClock } from "../app/services.tsx";
import { backendConfigured } from "../backend/backend.ts";
import { requestSync } from "../sync/background.ts";
import {
  createAppLockManager,
  isProtectedPath,
  type AppLockManager,
  type AppLockOutcome,
  type AppLockState,
} from "./appLock.ts";
import { getOrCreateDeviceId } from "./device.ts";
import { supabaseAppLockServer } from "./supabaseAppLockServer.ts";
import { DoorwayIcon, LockIcon } from "../ui/icons.tsx";
import { Screen } from "../ui/Screen.tsx";

/**
 * App Lock around the app (issue #14): while locked, protected routes show
 * the unlock screen instead of her history. Comfort Mode, onboarding and
 * the Acknowledgement page are never protected, so she is never PIN-locked
 * out of help. The PIN is checked on the server; this only holds the
 * on-phone state (and how long she was in the background).
 */

const HAS_PIN_CACHE_KEY = "forher.appLock.hasPin";

const AppLockContext = createContext<AppLockManager | null>(null);

export function useAppLockManager(): AppLockManager {
  const manager = use(AppLockContext);
  if (!manager) throw new Error("useAppLockManager needs an AppLockProvider above it");
  return manager;
}

export function useAppLockState(): AppLockState {
  const manager = useAppLockManager();
  return useSyncExternalStore(
    (onChange) => manager.subscribe(onChange),
    () => manager.getState(),
  );
}

function cachedHasPin(): boolean | undefined {
  try {
    const kept = localStorage.getItem(HAS_PIN_CACHE_KEY);
    return kept === "1" ? true : kept === "0" ? false : undefined;
  } catch {
    return undefined;
  }
}

function rememberHasPin(hasPin: boolean): void {
  try {
    localStorage.setItem(HAS_PIN_CACHE_KEY, hasPin ? "1" : "0");
  } catch {
    // No cache this visit: the server answer still locks on the next load.
  }
}

function thisDeviceId(): string {
  try {
    return getOrCreateDeviceId(localStorage);
  } catch {
    return "device-without-storage";
  }
}

export function AppLockProvider(props: { children: ReactNode }) {
  const clock = useClock();
  const signedIn = useSignedIn();
  const manager = useMemo(() => {
    const initialHasPin = cachedHasPin();
    return createAppLockManager({
      clock,
      server: supabaseAppLockServer,
      deviceId: thisDeviceId(),
      ...(initialHasPin === undefined ? {} : { initialHasPin }),
      onHasPinKnown: rememberHasPin,
    });
  }, [clock]);

  useEffect(() => {
    if (signedIn === true) void manager.refresh();
    if (signedIn === false) manager.signedOut();
  }, [manager, signedIn]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") manager.backgrounded();
      else manager.foregrounded();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { document.removeEventListener("visibilitychange", onVisibility); };
  }, [manager]);

  return <AppLockContext value={manager}>{props.children}</AppLockContext>;
}


/** The message for a failed PIN try, with the tries left when she has just used one. */
export function appLockFailureText(
  t: TFunction,
  outcome: Extract<AppLockOutcome, { ok: false }>,
): string {
  if (outcome.failure === "wrong-pin" && outcome.attemptsRemaining !== undefined) {
    return t("appLock.settings.failures.wrong-pin-left", { count: outcome.attemptsRemaining });
  }
  return t(`appLock.settings.failures.${outcome.failure}`);
}

export function UnlockScreen(props: { checking?: boolean }) {
  const { t } = useTranslation();
  const manager = useAppLockManager();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Extract<AppLockOutcome, { ok: false }> | null>(null);

  const onUnlock = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = new FormData(event.currentTarget).get("pin");
    setBusy(true);
    setFailure(null);
    const outcome = await manager.unlock(typeof typed === "string" ? typed : "");
    setBusy(false);
    // Her server rows were refusing this session until now; sync again.
    if (outcome.ok) requestSync();
    if (!outcome.ok) {
      setFailure(outcome);
      // A lockout answer from change/remove-style calls can leave the time
      // unknown; refresh so the tries left and lockout time are the server's.
      if (outcome.failure === "locked" || outcome.failure === "wrong-pin") void manager.refresh();
    }
  };

  return (
    <Screen title={t("appLock.title")} intro={props.checking ? undefined : t("appLock.why")}>
      {props.checking ? (
        <p role="status" className="panel text-muted">{t("appLock.checking")}</p>
      ) : (
        <form onSubmit={(event) => { void onUnlock(event); }} className="panel flex flex-col gap-4">
          <span className="grid size-12 place-items-center rounded-full border border-line text-ink-soft">
            <LockIcon className="size-6" />
          </span>
          <label className="field-label">
            {t("appLock.pinLabel")}
            <input
              name="pin"
              type="password"
              required
              inputMode="numeric"
              autoComplete="off"
              className="field text-center text-2xl tracking-[0.5em]"
            />
          </label>
          {failure && <p role="alert" className="note-error">{appLockFailureText(t, failure)}</p>}
          <button type="submit" disabled={busy} className="btn btn-primary btn-block">
            {busy ? t("account.working") : t("appLock.unlock")}
          </button>
          <p className="text-[0.9375rem] text-muted">{t("appLock.forgotten")}</p>
        </form>
      )}
      <Link to="/comfort" viewTransition className="btn btn-secondary btn-block">
        <DoorwayIcon />
        {t("appLock.comfortMode")}
      </Link>
    </Screen>
  );
}

/** Shows the unlock screen instead of a protected route while she is locked. */
export function AppLockGate(props: { children: ReactNode }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const signedIn = useSignedIn();
  const state = useAppLockState();

  if (!backendConfigured || signedIn !== true) return <>{props.children}</>;
  if (!isProtectedPath(pathname)) return <>{props.children}</>;
  if (state.hasPin === undefined) return <UnlockScreen checking />;
  if (state.hasPin && !state.unlocked) return <UnlockScreen />;
  return <>{props.children}</>;
}
