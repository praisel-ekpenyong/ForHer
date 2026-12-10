import type { RedFlag } from "../content/redFlags.ts";

/**
 * Which of the Red Flags in `flags` (versioned content, src/content) a Log
 * holds, matched by symptom id alone (issue #8, ADR-0002).
 *
 * Preset symptoms and Red Flags share one id namespace, so a preset id such
 * as `fainting` matches its Red Flag. Her custom symptoms are picked by
 * their uuid instead of their name, so one can never match here unless
 * content uses that exact id. With no shipped Red Flag content (a
 * production build before clinician sign-off) nothing matches.
 */
export function matchingRedFlags(symptomIds: readonly string[], flags: readonly RedFlag[]): RedFlag[] {
  const logged = new Set(symptomIds);
  return flags.filter((flag) => logged.has(flag.id));
}
