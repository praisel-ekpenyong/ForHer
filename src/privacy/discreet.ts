/**
 * Words that would tell someone glancing at her inbox, lock screen or
 * messages what ForHer is about. Wording others might see (sign-in emails,
 * notifications, Support Requests) must contain none of them (spec, stories 3,
 * 53 and 78; GLOSSARY). Each entry matches whole words only, so "padlock" and
 * "recycle" are fine.
 */
const INDISCREET = [
  "periods?",
  "menstrua\\w*",
  "cycles?",
  "pads?",
  "tampons?",
  "sanitary",
  "bleed\\w*",
  "cramp\\w*",
  "ovulat\\w*",
  "fertil\\w*",
  "pregnan\\w*",
  "pms",
];

const pattern = new RegExp(`\\b(?:${INDISCREET.join("|")})\\b`, "giu");

/** The indiscreet words in `text`, lower-cased, in the order they appear. */
export function findIndiscreetWords(text: string): string[] {
  return [...text.matchAll(pattern)].map((match) => match[0].toLowerCase());
}
