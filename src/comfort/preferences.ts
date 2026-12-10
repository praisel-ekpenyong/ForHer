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
const DEFAULTS: ComfortPreferences = ComfortPreferences.parse({});

/** How long Comfort Mode waits for the phone's storage before showing the usual order. */
const STORAGE_PATIENCE_MS = 500;

export async function loadComfortPreferences(): Promise<ComfortPreferences> {
  try {
    const stored = await db.preferences.get(KEY);
    const parsed = ComfortPreferences.safeParse(stored?.value ?? {});
    return parsed.success ? parsed.data : DEFAULTS;
  } catch {
    // Comfort Mode must work even if the phone's storage doesn't.
    return DEFAULTS;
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
 * Her Comfort Mode preferences as they were when the screen opened; undefined
 * only briefly. If storage doesn't answer quickly, the defaults are used, so
 * content is never held back.
 */
export function useComfortPreferencesAtOpen(): ComfortPreferences | undefined {
  return useLoadedOnce(() =>
    Promise.race([
      loadComfortPreferences(),
      new Promise<ComfortPreferences>((resolve) => setTimeout(() => { resolve(DEFAULTS); }, STORAGE_PATIENCE_MS)),
    ]),
  );
}
