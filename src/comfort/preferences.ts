import { useEffect, useState } from "react";
import { z } from "zod";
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
const DEFAULTS: ComfortPreferences = { helpfulTechniques: [], savedClinic: null };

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

async function update(change: (current: ComfortPreferences) => ComfortPreferences): Promise<void> {
  await db.transaction("rw", db.preferences, async () => {
    const current = await loadComfortPreferences();
    await db.preferences.put({ key: KEY, value: change(current) });
  });
}

export function setTechniqueHelpful(id: string, helpful: boolean): Promise<void> {
  return update((current) => {
    const others = current.helpfulTechniques.filter((t) => t !== id);
    return { ...current, helpfulTechniques: helpful ? [...others, id] : others };
  });
}

export function saveClinic(clinic: SavedClinic | null): Promise<void> {
  return update((current) => ({ ...current, savedClinic: clinic }));
}

/** Her Comfort Mode preferences as they were when the screen opened; undefined while loading. */
export function useComfortPreferencesAtOpen(): ComfortPreferences | undefined {
  const [preferences, setPreferences] = useState<ComfortPreferences>();
  useEffect(() => {
    let mounted = true;
    void loadComfortPreferences().then((loaded) => {
      if (mounted) setPreferences(loaded);
    });
    return () => {
      mounted = false;
    };
  }, []);
  return preferences;
}
