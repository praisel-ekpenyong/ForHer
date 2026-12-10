import { liveQuery } from "dexie";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { useClock } from "../app/services.tsx";
import { backend, backendConfigured } from "../backend/backend.ts";
import { db } from "../store/db.ts";
import { decideLock, shouldRelock, type LockState, type ServerLockStatus } from "./decision.ts";
import { fetchLockStatus } from "./lock.ts";

/**
 * Keeps track of App Lock for every screen (ADR-0009): who is signed in, whose
 * data this phone holds, what the server says about this session, and whether
 * she entered her PIN since the app started or last locked. Comfort Mode does
 * not use any of this and never waits for it.
 */
export interface AppLock {
  state: LockState;
  /** The server's last answer, for her PIN settings. */
  server: ServerLockStatus | "unreachable" | undefined;
  /** Call after the server accepted her PIN in this session. */
  unlocked(): void;
  /** Asks the server again, as after she sets, changes or removes her PIN. */
  refresh(): void;
}

const AppLockContext = createContext<AppLock | null>(null);

/** The auth session an access token belongs to ("" if it can't be read). */
function sessionIdIn(accessToken: string): string {
  try {
    const payload = (accessToken.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const claims: unknown = JSON.parse(atob(payload));
    const id = typeof claims === "object" && claims !== null ? (claims as Record<string, unknown>)["session_id"] : undefined;
    return typeof id === "string" ? id : "";
  } catch {
    return "";
  }
}

/** Everyone whose data sync has recorded on this phone. */
function dataOwners(): Promise<string[]> {
  return db.syncState.toArray().then((states) => [...new Set(states.map((state) => state.userId))]);
}

export function AppLockProvider(props: { children: ReactNode }) {
  const clock = useClock();
  const [userId, setUserId] = useState<string | null | undefined>(backendConfigured ? undefined : null);
  const [owners, setOwners] = useState<string[] | undefined>(backendConfigured ? undefined : []);
  const [server, setServer] = useState<ServerLockStatus | "unreachable" | undefined>();
  const [unlockedWithPin, setUnlockedWithPin] = useState(false);
  // Bumped to ask the server again.
  const [asked, setAsked] = useState(0);
  const hiddenAt = useRef<number | null>(null);

  // Who is signed in, and in which session. A new session (even for the same
  // User) or none forgets everything known about the last one; a token
  // refresh keeps the session, so it changes nothing.
  useEffect(() => {
    if (!backendConfigured) return;
    const auth = backend().auth;
    let current: string | null | undefined;
    const follow = (session: { user: { id: string }; access_token: string } | null) => {
      const next = session ? `${session.user.id}:${sessionIdIn(session.access_token)}` : null;
      if (next === current) return;
      current = next;
      setServer(undefined);
      setUnlockedWithPin(false);
      setUserId(session ? session.user.id : null);
      setAsked((n) => n + 1);
    };
    void auth.getSession().then(({ data }) => { follow(data.session); });
    const { data } = auth.onAuthStateChange((_event, session) => { follow(session); });
    return () => { data.subscription.unsubscribe(); };
  }, []);

  // Whose data this phone holds.
  useEffect(() => {
    if (!backendConfigured) return;
    const subscription = liveQuery(dataOwners).subscribe({
      next: setOwners,
      // Can't tell: treat the phone as holding someone's data, which stays locked.
      error: () => { setOwners(["unknown"]); },
    });
    return () => { subscription.unsubscribe(); };
  }, []);

  // Asks the server about this session.
  useEffect(() => {
    if (!backendConfigured || !userId) return;
    let current = true;
    void fetchLockStatus().then((status) => {
      if (current) setServer(status);
    });
    return () => { current = false; };
  }, [userId, asked]);

  // Locks again after a minute in the background, and asks the server again.
  useEffect(() => {
    if (!backendConfigured) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = clock.now().getTime();
        return;
      }
      const relock = shouldRelock(hiddenAt.current, clock.now().getTime());
      hiddenAt.current = null;
      if (relock) {
        setUnlockedWithPin(false);
        setServer(undefined);
        setAsked((n) => n + 1);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { document.removeEventListener("visibilitychange", onVisibility); };
  }, [clock]);

  // Locked while offline: try again when the connection returns.
  useEffect(() => {
    if (server !== "unreachable") return;
    const retry = () => { setAsked((n) => n + 1); };
    window.addEventListener("online", retry);
    return () => { window.removeEventListener("online", retry); };
  }, [server]);

  const state = decideLock({ backendConfigured, userId, dataOwners: owners, server, unlockedWithPin });

  const value: AppLock = {
    state,
    server,
    unlocked: () => {
      setUnlockedWithPin(true);
      // The server just accepted her PIN here, so this session is trusted.
      setServer((known) => (typeof known === "object" ? { ...known, pinSet: true, sessionTrusted: true, retryAfterSeconds: 0 } : known));
      setAsked((n) => n + 1);
    },
    refresh: () => { setAsked((n) => n + 1); },
  };

  return <AppLockContext value={value}>{props.children}</AppLockContext>;
}

export function useAppLock(): AppLock {
  const lock = use(AppLockContext);
  if (!lock) throw new Error("useAppLock needs an AppLockProvider above it");
  return lock;
}
