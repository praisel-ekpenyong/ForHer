import { z } from "zod";
import { isTypicalCycleLength } from "./cycleInfo.ts";
import { displayNameFrom } from "./displayName.ts";

/**
 * Her sign-up answers (date of birth, display name, and what she told us
 * about her last period — issue #5), kept on this phone while she is away at
 * Google (issue #4). She answers them before leaving, so the age check still
 * happens before anything reaches the server. The cycle answers are optional
 * here: an older kept answer, from before onboarding asked, has none.
 *
 * Kept in the tab's sessionStorage, never on the server, and removed as soon
 * as they are read back. If she comes back in another tab (an installed app
 * can reopen in the browser), they are simply missing and she is asked again.
 */

const KEY = "forher.pendingSignup";

const PendingSignup = z.object({
  dateOfBirth: z.iso.date(),
  displayName: z.string().refine((name) => displayNameFrom(name) === name),
  lastPeriodStart: z.iso.date().nullish(),
  typicalCycleLength: z.number().refine(isTypicalCycleLength).nullish(),
});

export type PendingSignup = z.infer<typeof PendingSignup>;

export function keepPendingSignup(storage: Storage, details: PendingSignup): void {
  storage.setItem(KEY, JSON.stringify(details));
}

export function forgetPendingSignup(storage: Storage): void {
  storage.removeItem(KEY);
}

/** Her kept answers, removed as they are read. Null if there are none, or they are damaged. */
export function takePendingSignup(storage: Storage): PendingSignup | null {
  const kept = storage.getItem(KEY);
  storage.removeItem(KEY);
  if (kept === null) return null;
  try {
    const parsed = PendingSignup.safeParse(JSON.parse(kept));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
