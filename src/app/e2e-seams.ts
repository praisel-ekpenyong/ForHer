import { createControllableClock, type ControllableClock } from "../clock/clock.ts";
import { createRecordingDispatch } from "../dispatch/dispatch.ts";
import { PILOT_FEATURES } from "../plus/features.ts";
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
}

declare global {
  interface Window {
    __FORHER_E2E__?: E2ESeams;
  }
}

export function createE2EServices(): AppServices {
  const seams = (window.__FORHER_E2E__ ??= {});
  const clock = createControllableClock(seams.now ? new Date(seams.now) : new Date());
  const { dispatch, opened } = createRecordingDispatch();
  seams.clock = clock;
  seams.opened = opened;
  return { clock, dispatch, features: { plusUnlocked: seams.plusUnlocked ?? PILOT_FEATURES.plusUnlocked } };
}
