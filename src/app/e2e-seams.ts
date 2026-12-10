import { createControllableClock, type ControllableClock } from "../clock/clock.ts";
import { createRecordingDispatch } from "../dispatch/dispatch.ts";
import { PILOT_FEATURES } from "../plus/features.ts";
import type { PushRegistrar } from "../push/pushSubscription.ts";
import type { AppServices } from "./services.tsx";

/**
 * Test seams for the Playwright build (`vite build --mode e2e`). Never in the
 * production bundle: main.tsx only imports this behind a mode check that Vite
 * replaces with a constant.
 *
 * A test sets `window.__FORHER_E2E__ = { now: "<ISO time>" }` in an init
 * script, then reads `opened` and drives `clock` from the page. Setting
 * `plusUnlocked: false` applies the free tier's limits, as after the pilot.
 */
export interface E2ESeams {
  now?: string;
  plusUnlocked?: boolean;
  opened?: readonly string[];
  clock?: ControllableClock;
  /** Push registrar calls from the fake below ("permission", "subscribe", …), oldest first. */
  pushCalls?: string[];
}

declare global {
  interface Window {
    __FORHER_E2E__?: E2ESeams;
  }
}

/** The endpoint the fake registrar subscribes with; the keys are shaped like real ones so server checks accept them. */
const E2E_PUSH_SUBSCRIPTION = {
  endpoint: "https://push.example/e2e-phone",
  keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) },
};

/**
 * A push registrar that grants permission and subscribes with a fixed fake
 * subscription, so e2e tests can turn Period Prep on and check the stored
 * row without a real push service (issue #16). The row itself is stored by
 * the real store against local Supabase.
 */
function recordingPushRegistrar(seams: E2ESeams): PushRegistrar {
  const calls = (seams.pushCalls ??= []);
  return {
    requestPermission: () => { calls.push("permission"); return Promise.resolve(true); },
    subscribe: () => { calls.push("subscribe"); return Promise.resolve(E2E_PUSH_SUBSCRIPTION); },
    unsubscribe: () => { calls.push("unsubscribe"); return Promise.resolve(); },
    currentEndpoint: () => { calls.push("current"); return Promise.resolve(E2E_PUSH_SUBSCRIPTION.endpoint); },
  };
}

export function createE2EServices(): AppServices {
  const seams = (window.__FORHER_E2E__ ??= {});
  const clock = createControllableClock(seams.now ? new Date(seams.now) : new Date());
  const { dispatch, opened } = createRecordingDispatch();
  seams.clock = clock;
  seams.opened = opened;
  return {
    clock,
    dispatch,
    features: { plusUnlocked: seams.plusUnlocked ?? PILOT_FEATURES.plusUnlocked },
    pushRegistrar: recordingPushRegistrar(seams),
  };
}
