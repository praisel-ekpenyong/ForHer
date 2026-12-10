import { z } from "zod";
import { useLoadedOnce } from "../app/useLoadedOnce.ts";
import type { Position } from "../location/location.ts";
import { db } from "../store/db.ts";
import { SUPPORT_REQUEST_KINDS, type SupportRequestKind } from "../support-requests/composer.ts";

/**
 * What Comfort Mode remembers on this phone: the techniques she marked
 * helpful, her saved clinic, and — under its own key below — the last place
 * a successful location read found. Nothing from her history (GLOSSARY,
 * App Lock).
 */
const ComfortPreferences = z.object({
  helpfulTechniques: z.array(z.string()).default([]),
  savedClinic: z.object({ name: z.string().min(1), phone: z.string().min(1) }).nullable().default(null),
  /** The Support Request kinds she chose for Comfort Mode (issue #11); every kind until she chooses fewer. */
  supportRequestKinds: z.array(z.enum(SUPPORT_REQUEST_KINDS)).default([...SUPPORT_REQUEST_KINDS]),
});

export type ComfortPreferences = z.infer<typeof ComfortPreferences>;
export type SavedClinic = NonNullable<ComfortPreferences["savedClinic"]>;

const KEY = "comfort";
export const DEFAULT_COMFORT_PREFERENCES: ComfortPreferences = ComfortPreferences.parse({});

export async function loadComfortPreferences(): Promise<ComfortPreferences> {
  try {
    const stored = await db.preferences.get(KEY);
    const parsed = ComfortPreferences.safeParse(stored?.value ?? {});
    return parsed.success ? parsed.data : DEFAULT_COMFORT_PREFERENCES;
  } catch {
    // Comfort Mode must work even if the phone's storage doesn't.
    return DEFAULT_COMFORT_PREFERENCES;
  }
}

async function updateComfortPreferences(change: (current: ComfortPreferences) => ComfortPreferences): Promise<void> {
  await db.transaction("rw", db.preferences, async () => {
    const current = await loadComfortPreferences();
    await db.preferences.put({ key: KEY, value: change(current) });
  });
}

export function setTechniqueHelpful(id: string, helpful: boolean): Promise<void> {
  return updateComfortPreferences((current) => {
    const others = current.helpfulTechniques.filter((t) => t !== id);
    return { ...current, helpfulTechniques: helpful ? [...others, id] : others };
  });
}

export function saveClinic(clinic: SavedClinic): Promise<void> {
  return updateComfortPreferences((current) => ({ ...current, savedClinic: clinic }));
}

/**
 * The Support Request kinds she wants in Comfort Mode, in the usual order.
 * Choosing none keeps the ones she had: Comfort Mode must always offer her
 * a way to ask for help.
 */
export function setSupportRequestKinds(kinds: readonly SupportRequestKind[]): Promise<void> {
  const chosen = SUPPORT_REQUEST_KINDS.filter((kind) => kinds.includes(kind));
  return updateComfortPreferences((current) => ({
    ...current,
    supportRequestKinds: chosen.length > 0 ? chosen : current.supportRequestKinds,
  }));
}

const LastKnownPosition = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const LAST_POSITION_KEY = "comfort-last-position";

/**
 * The last place a successful location read found. It lives under its own
 * key, apart from ComfortPreferences, and must never sync: her precise
 * location stays on this phone (ADR-0005, few companies handling her data).
 * Comfort Mode uses it only to sort hospitals when the browser will not hand
 * over a fresh position without prompting again (see locationPermission).
 * Storage failing must never break Comfort Mode, so these swallow errors.
 */
export async function loadLastKnownPosition(): Promise<Position | null> {
  try {
    const stored = await db.preferences.get(LAST_POSITION_KEY);
    const parsed = LastKnownPosition.safeParse(stored?.value);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function rememberPosition(position: Position): Promise<void> {
  const parsed = LastKnownPosition.safeParse(position);
  if (!parsed.success) return;
  try {
    await db.preferences.put({ key: LAST_POSITION_KEY, value: parsed.data });
  } catch {
    // She may have no usable storage; sorting next time just starts over.
  }
}

/** Forgets the remembered place, as when she refuses location in setup. */
export async function forgetLastKnownPosition(): Promise<void> {
  try {
    await db.preferences.delete(LAST_POSITION_KEY);
  } catch {
    // As above: no usable storage, nothing to forget.
  }
}

/** Her stored Comfort Mode preferences, read once when the screen opens; undefined until storage answers. */
export function useStoredComfortPreferences(): ComfortPreferences | undefined {
  return useLoadedOnce(loadComfortPreferences);
}
