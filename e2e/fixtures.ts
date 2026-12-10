import { test as base, type Page } from "@playwright/test";
import type { E2ESeams } from "../src/app/e2e-seams.ts";

export interface Seams {
  /** Start the app at this moment instead of the real time. Call before `page.goto`. */
  startAt(moment: Date): Promise<void>;
  /** Every link the app opened through Dispatch, oldest first. */
  openedLinks(): Promise<readonly string[]>;
  /** Turn ForHer Plus off, as after the pilot, so the free tier's limits apply. Call before `page.goto`. */
  lockPlus(): Promise<void>;
  /** Move the app's clock on. */
  advanceBy(duration: Duration): Promise<void>;
  /** Send the app to the background, as when she switches apps or locks the phone. */
  hide(): Promise<void>;
  /** Bring the app back to the foreground. */
  show(): Promise<void>;
  /** Every call the fake push registrar received, oldest first (issue #16). */
  pushCalls(): Promise<readonly string[]>;
}

type Duration = Parameters<NonNullable<E2ESeams["clock"]>["advanceBy"]>[0];

/** Playwright can't send a page to the background, so the page is told it was. */
function setVisibility(page: Page, state: "hidden" | "visible"): Promise<void> {
  return page.evaluate((visibility) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => visibility === "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

function seamsFor(page: Page): Seams {
  return {
    startAt: async (moment) => {
      await page.addInitScript((now) => {
        window.__FORHER_E2E__ = { ...window.__FORHER_E2E__, now } satisfies E2ESeams;
      }, moment.toISOString());
    },
    lockPlus: async () => {
      await page.addInitScript(() => {
        window.__FORHER_E2E__ = { ...window.__FORHER_E2E__, plusUnlocked: false } satisfies E2ESeams;
      });
    },
    openedLinks: () => page.evaluate(() => [...(window.__FORHER_E2E__?.opened ?? [])]),
    advanceBy: (duration) =>
      page.evaluate((by) => {
        const clock = window.__FORHER_E2E__?.clock;
        if (!clock) throw new Error("The app has no test clock: is this the e2e build?");
        clock.advanceBy(by);
      }, duration),
    hide: () => setVisibility(page, "hidden"),
    show: () => setVisibility(page, "visible"),
    pushCalls: () => page.evaluate(() => [...(window.__FORHER_E2E__?.pushCalls ?? [])]),
  };
}

export const test = base.extend<{ seams: Seams }>({
  seams: async ({ page }, use) => {
    await use(seamsFor(page));
  },
});

export { expect } from "@playwright/test";
