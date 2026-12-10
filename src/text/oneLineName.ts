/**
 * `typed` as one trimmed line, with line breaks, tabs and other control
 * characters turned into single spaces; null if that is empty or longer than
 * `max` characters.
 */
export function oneLineName(typed: string, max: number): string | null {
  const name = typed.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim();
  // Code points on purpose: that's what Postgres `char_length` counts, so the
  // app never accepts a name the database would refuse.
  // eslint-disable-next-line @typescript-eslint/no-misused-spread
  if (name === "" || [...name].length > max) return null;
  return name;
}
