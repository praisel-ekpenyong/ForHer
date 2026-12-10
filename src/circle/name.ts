import { oneLineName } from "../account/displayName.ts";

/** Longest Circle Member name, in characters (the database agrees: …_circle_members.sql). */
export const MEMBER_NAME_MAX = 60;

/** The Circle Member's name as stored, or null if it can't be used. */
export function memberNameFrom(typed: string): string | null {
  return oneLineName(typed, MEMBER_NAME_MAX);
}
