import { test as base, type Page } from "@playwright/test";
import type { E2ESeams } from "../src/app/e2e-seams.ts";

export interface Seams {
  /** Start the app at this moment instead of the real time. Call before `page.goto`. */
  startAt(moment: Date): Promise<void>;
  /** Every link the app opened through Dispatch, oldest first. */
  openedLinks(): Promise<readonly string[]>;
  /** Turn ForHer Plus off, as after the pilot, so the free tier's limits apply. Call before `page.goto`. */
  lockPlus(): Promise<void>;
  /** Every call the fake push registrar received, oldest first (issue #16). */
  pushCalls(): Promise<readonly string[]>;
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
    pushCalls: () => page.evaluate(() => [...(window.__FORHER_E2E__?.pushCalls ?? [])]),
  };
}

export const test = base.extend<{ seams: Seams }>({
  seams: async ({ page }, use) => {
    await use(seamsFor(page));
  },
});

export { expect } from "@playwright/test";
