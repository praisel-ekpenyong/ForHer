import {
  ensureDeletionCredential,
  prepareSyncForQuickWipe,
} from "../account/quickWipe.ts";
import { realQuickWipeDeps } from "../account/supabaseQuickWipeServer.ts";
import { backend, backendConfigured } from "../backend/backend.ts";
import { localChanges } from "../store/localChanges.ts";
import { syncAcknowledgements } from "./acknowledgementSync.ts";
import { syncCircle } from "./circleSync.ts";
import { syncCustomSymptoms } from "./customSymptomSync.ts";
import { syncEvents } from "./eventSync.ts";
import { syncLogs } from "./logSync.ts";
import { supabaseAcknowledgementServer } from "./supabaseAcknowledgementServer.ts";
import { supabaseCircleServer } from "./supabaseCircleServer.ts";
import { supabaseCustomSymptomServer } from "./supabaseCustomSymptomServer.ts";
import { supabaseEventServer } from "./supabaseEventServer.ts";
import { supabaseLogServer } from "./supabaseLogServer.ts";
import { supabaseServer } from "./supabaseServer.ts";
import { supabaseSupportRequestServer } from "./supabaseSupportRequestServer.ts";
import { syncSupportRequests } from "./supportRequestSync.ts";
import { sync, type SyncOutcome } from "./sync.ts";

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

/**
 * All the domains' outcomes as one: signed-out from any domain wins over
 * failed and synced (she is signed out — nothing else matters), then
 * failed wins over synced. The last domain's outcome alone would mask an
 * earlier signed-out (#61).
 */
export function combineSyncOutcomes(outcomes: readonly SyncOutcome[]): SyncOutcome {
  if (outcomes.includes("signed-out")) return "signed-out";
  if (outcomes.includes("failed")) return "failed";
  return "synced";
}

/** Her preferences, then her Circle Members, her Logs and custom symptoms, then her Support Requests and their Acknowledgements, then her pilot events: "failed" if any failed, "signed-out" if any domain found her signed out. */
async function syncEverything(): Promise<SyncOutcome> {
  // Quick Wipe (issue #18): finish a pending server deletion before syncing,
  // and never sync for the wiped account — syncing her would pull her old
  // server rows back onto the wiped phone.
  if (await prepareSyncForQuickWipe(realQuickWipeDeps()).catch(() => false)) return "signed-out";
  const preferences = await sync(supabaseServer);
  const circle = await syncCircle(supabaseCircleServer);
  const logs = await syncLogs(supabaseLogServer);
  const customSymptoms = await syncCustomSymptoms(supabaseCustomSymptomServer);
  const supportRequests = await syncSupportRequests(supabaseSupportRequestServer);
  const acknowledgements = await syncAcknowledgements(supabaseAcknowledgementServer);
  const events = await syncEvents(supabaseEventServer);
  return combineSyncOutcomes([preferences, circle, logs, customSymptoms, supportRequests, acknowledgements, events]);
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
      let outcome = await syncEverything();
      while (takeRequest()) outcome = await syncEverything();
      if (outcome === "failed") retry = setTimeout(requestSync, RETRY_MS);
    } finally {
      running = false;
    }
  })();
}

/**
 * Keeps her preferences, Circle Members, Logs, custom symptoms, Support Requests, Acknowledgements and pilot events in sync (ADR-0005): when the app opens or comes back
 * into view, when the phone comes back online, when she signs in, and after
 * every change she makes. Builds without a backend (PR previews) never sync.
 */
export function startSync(): void {
  if (!backendConfigured) return;
  requestSync();
  window.addEventListener("online", requestSync);
  // Regaining focus as well as becoming visible (#12): an Acknowledgement
  // pulled here is what turns Sent into On it on her phone, and focus can
  // return (another window/app side by side) without a visibility change.
  window.addEventListener("focus", requestSync);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") requestSync();
  });
  localChanges.addEventListener("change", requestSync);
  backend().auth.onAuthStateChange((event) => {
    // Supabase asks that its callbacks don't call back into it directly.
    if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
      setTimeout(() => {
        // She has a session: keep the deletion token Quick Wipe may need
        // while offline (issue #18), then sync — which first finishes any
        // pending deletion for her.
        void ensureDeletionCredential(realQuickWipeDeps())
          .catch(() => false)
          .finally(requestSync);
      }, 0);
    }
  });
}
