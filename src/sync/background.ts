import { backend, backendConfigured } from "../backend/backend.ts";
import { localChanges } from "../store/localChanges.ts";
import { syncAcknowledgements } from "./acknowledgementSync.ts";
import { syncCircle } from "./circleSync.ts";
import { syncCustomSymptoms } from "./customSymptomSync.ts";
import { syncLogs } from "./logSync.ts";
import { supabaseAcknowledgementServer } from "./supabaseAcknowledgementServer.ts";
import { supabaseCircleServer } from "./supabaseCircleServer.ts";
import { supabaseCustomSymptomServer } from "./supabaseCustomSymptomServer.ts";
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

/** Her preferences, then her Circle Members, her Logs and custom symptoms, then her Support Requests and their Acknowledgements: "failed" if any failed. */
async function syncEverything(): Promise<SyncOutcome> {
  const preferences = await sync(supabaseServer);
  const circle = await syncCircle(supabaseCircleServer);
  const logs = await syncLogs(supabaseLogServer);
  const customSymptoms = await syncCustomSymptoms(supabaseCustomSymptomServer);
  const supportRequests = await syncSupportRequests(supabaseSupportRequestServer);
  const acknowledgements = await syncAcknowledgements(supabaseAcknowledgementServer);
  const failed = [preferences, circle, logs, customSymptoms, supportRequests, acknowledgements].includes("failed");
  return failed ? "failed" : acknowledgements;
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
 * Keeps her preferences, Circle Members, Logs, custom symptoms, Support Requests and Acknowledgements in sync (ADR-0005): when the app opens or comes back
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
