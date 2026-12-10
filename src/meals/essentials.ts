/**
 * The essentials she can say she uses (#15; spec, story 82), so restock
 * reminders in Period Prep match her. Ids are stored and synced; the words
 * she sees live in src/i18n/en.ts under `meals.essentials`.
 */
export const ESSENTIALS = ["pads", "tampons", "cup", "pain-relief"] as const;
export type Essential = (typeof ESSENTIALS)[number];
