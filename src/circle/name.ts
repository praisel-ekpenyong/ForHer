import { oneLineName } from "../text/oneLineName.ts";

/** Longest Circle Member name, in characters (the database agrees: …_circle_members.sql). */
export const CIRCLE_MEMBER_NAME_MAX = 60;

/** The Circle Member's name as stored, or null if it can't be used. */
export function circleMemberNameFrom(typed: string): string | null {
  return oneLineName(typed, CIRCLE_MEMBER_NAME_MAX);
}
