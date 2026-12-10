/**
 * Feature flags for ForHer Plus. Anything on ADR-0004's free list never
 * depends on these. During the pilot every Plus feature is unlocked (spec,
 * module 14), so a pilot build has no limits; turning `plusUnlocked` off
 * brings the free tier's limits back. E2E tests can switch it through the
 * test seams (src/app/e2e-seams.ts).
 */
export interface Features {
  plusUnlocked: boolean;
}

export const PILOT_FEATURES: Features = { plusUnlocked: true };

/** A free Support Circle holds this many Circle Members (ADR-0004). */
export const FREE_CIRCLE_MEMBERS = 3;

export function canAddCircleMember(count: number, features: Features): boolean {
  return features.plusUnlocked || count < FREE_CIRCLE_MEMBERS;
}
