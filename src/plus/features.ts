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
 * ⚠️ PILOT-PLACEHOLDER PRICE — NEEDS HUMAN CONFIRMATION BEFORE ANY REAL USE.
 *
 * No price for ForHer Plus exists anywhere in this repo or spec (searched:
 * src, docs/spec-v1.md mentions only "its price"). Issue #20 requires the
 * Plus screen to show a price, so this ONE constant is an invented pilot
 * placeholder (₦2,000/month) pending a product decision — it is not a
 * pricing decision, nothing is charged at it, and changing the decision
 * means changing only here (the screen formats this label). Flagged in the
 * #20 implementation report for human/code review.
 */
export const PLUS_PILOT_PRICE_NAIRA = 2000;

/** The placeholder price as shown on the Plus screen, e.g. "₦2,000". */
export const PLUS_PILOT_PRICE_LABEL = `₦${PLUS_PILOT_PRICE_NAIRA.toLocaleString("en-NG")}`;

export function canAddCircleMember(count: number, features: Features): boolean {
  return features.plusUnlocked || count < FREE_CIRCLE_MEMBERS;
}
