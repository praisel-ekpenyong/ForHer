/** Longest display name, counted in characters (Postgres `char_length`, so the database agrees). */
export const DISPLAY_NAME_MAX = 40;

/**
 * The display name as it is stored, or null if it can't be used. It is what
 * Circle Members see in her messages (spec, story 10), so it is always one
 * line: line breaks, tabs and other control characters become single spaces.
 */
export function displayNameFrom(typed: string): string | null {
  const name = typed.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim();
  // Code points on purpose: that's what Postgres `char_length` counts, so the
  // app never accepts a name the database would refuse.
  // eslint-disable-next-line @typescript-eslint/no-misused-spread
  if (name === "" || [...name].length > DISPLAY_NAME_MAX) return null;
  return name;
}
