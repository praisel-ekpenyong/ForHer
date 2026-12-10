import type { CircleMember } from "../circle/circleMembers.ts";
import { messageLink } from "../circle/links.ts";
import { messageText } from "../circle/wording.ts";

/**
 * What the Period Prep screen shows (issue #16): the essentials she uses, a
 * few meals she has liked, and Circle Heads-up prompts for the Circle
 * Members she opted in — and nobody else. Pure helpers, so the screen is a
 * thin rendering of these and tests can pin the behaviour without a DOM.
 */

/** How many liked meals Period Prep suggests. */
export const PERIOD_PREP_MEALS = 3;

/** Up to `limit` meals she liked (in the order she liked them), skipping ids no known meal matches. */
export function likedMealsForPrep<T extends { id: string }>(
  likedIds: readonly string[] | undefined,
  meals: readonly T[],
  limit: number = PERIOD_PREP_MEALS,
): T[] {
  const byId = new Map(meals.map((meal) => [meal.id, meal]));
  const liked: T[] = [];
  for (const id of likedIds ?? []) {
    const meal = byId.get(id);
    if (meal && !liked.includes(meal)) liked.push(meal);
    if (liked.length >= limit) break;
  }
  return liked;
}

/** The essentials she uses, in catalogue order. */
export function essentialsForPrep<T extends string>(
  ids: readonly string[] | undefined,
  catalogue: readonly T[],
): T[] {
  const used = new Set(ids ?? []);
  return catalogue.filter((essential) => used.has(essential));
}

/** The Circle Members she opted in for a Circle Heads-up. */
export function headsUpMembers<T extends { headsUp: boolean }>(
  members: readonly T[] | undefined,
): T[] {
  return (members ?? []).filter((circleMember) => circleMember.headsUp);
}

/**
 * The pre-filled WhatsApp/SMS link for a Circle Heads-up to this Circle Member:
 * her own wording for "circle-heads-up" if she wrote some, else the discreet
 * default. She sends it from her own phone (ADR-0008); Dispatch opens it.
 */
export function circleHeadsUpLink(circleMember: CircleMember): string {
  return messageLink(circleMember, messageText("circle-heads-up", circleMember));
}
