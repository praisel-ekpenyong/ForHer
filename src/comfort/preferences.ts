import { z } from "zod";
import { useLoadedOnce } from "../app/useLoadedOnce.ts";
import { db } from "../store/db.ts";

/**
 * What Comfort Mode remembers on this phone: the techniques she marked
 * helpful and her saved clinic. Nothing from her history (GLOSSARY, App Lock).
 */
const ComfortPreferences = z.object({
  helpfulTechniques: z.array(z.string()).default([]),
  savedClinic: z.object({ name: z.string().min(1), phone: z.string().min(1) }).nullable().default(null),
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

/** Her stored Comfort Mode preferences, read once when the screen opens; undefined until storage answers. */
export function useStoredComfortPreferences(): ComfortPreferences | undefined {
  return useLoadedOnce(loadComfortPreferences);
}
