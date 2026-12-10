import { backend, backendConfigured } from "../backend/backend.ts";
import { localChanges } from "../preferences/lists.ts";
import { supabaseServer } from "./supabaseServer.ts";
import { sync } from "./sync.ts";

/** How long to wait before trying again after a sync failed, such as on a bad connection. */
const RETRY_MS = 30_000;

let running = false;
let requestedAgain = false;
let retry: ReturnType<typeof setTimeout> | undefined;

/** Whether a sync was asked for while one ran, clearing the ask. */
function takeRequest(): boolean {
  const requested = requestedAgain;
  requestedAgain = false;
  return requested;
}

/** Syncs now, or straight after the sync already running. Never throws. */
export function requestSync(): void {
  if (running) {
    requestedAgain = true;
    return;
  }
  running = true;
  requestedAgain = false;
  clearTimeout(retry);
  void (async () => {
    try {
      let outcome = await sync(supabaseServer);
      while (takeRequest()) outcome = await sync(supabaseServer);
      if (outcome === "failed") retry = setTimeout(requestSync, RETRY_MS);
    } finally {
      running = false;
    }
  })();
}

/**
 * Keeps her preferences in sync (ADR-0005): when the app opens or comes back
 * into view, when the phone comes back online, when she signs in, and after
 * every change she makes. Builds without a backend (PR previews) never sync.
 */
export function startSync(): void {
  if (!backendConfigured) return;
  requestSync();
  window.addEventListener("online", requestSync);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") requestSync();
  });
  localChanges.addEventListener("change", requestSync);
  backend().auth.onAuthStateChange((event) => {
    // Supabase asks that its callbacks don't call back into it directly.
    if (event === "SIGNED_IN") setTimeout(requestSync, 0);
  });
}
