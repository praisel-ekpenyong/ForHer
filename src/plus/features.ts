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

/**
 * Planned ForHer Plus prices, decided by the product owner: ₦4,999/month
 * or ₦24,999/year. These are the ONLY price constants (the screen formats
 * these labels); nothing is charged at them during the pilot — the screen
 * says so. The yearly saving shown is the true arithmetic difference
 * against 12 monthly payments, never a months-free claim.
 */
export const PLUS_MONTHLY_PRICE_NAIRA = 4999;
export const PLUS_YEARLY_PRICE_NAIRA = 24999;

/** What a year of monthly payments costs over the yearly price (₦34,989). */
export const PLUS_YEARLY_SAVING_NAIRA = PLUS_MONTHLY_PRICE_NAIRA * 12 - PLUS_YEARLY_PRICE_NAIRA;

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

/** The planned prices as shown on the Plus screen, e.g. "₦4,999". */
export const PLUS_MONTHLY_PRICE_LABEL = naira(PLUS_MONTHLY_PRICE_NAIRA);
export const PLUS_YEARLY_PRICE_LABEL = naira(PLUS_YEARLY_PRICE_NAIRA);
export const PLUS_YEARLY_SAVING_LABEL = naira(PLUS_YEARLY_SAVING_NAIRA);

export function canAddCircleMember(count: number, features: Features): boolean {
  return features.plusUnlocked || count < FREE_CIRCLE_MEMBERS;
}
