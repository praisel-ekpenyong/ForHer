import type { ContentItem } from "./signOff.ts";

// The Red Flag list: symptoms whose presence in a Log moves the guidance
// away from self-care and towards getting medical help (ADR-0002).
//
// Version 1 is signed off by Dr James Smith (Gynaecologist) on 2026-12-10,
// so these items live outside the placeholder guard and ship in production
// (signOff.ts). If any wording changes, bump its version and put it back
// inside a `PLACEHOLDERS_ALLOWED ? … : …` guard as a placeholder until it
// is signed off again.
//
// Each `id` is also a preset symptom id in a Log (src/logs/logs.ts): logging
// that symptom matches this Red Flag (issue #8). Keep the two lists in step —
// src/logs/redFlagGuidance.test.ts checks it. Custom symptoms use made-up
// ids, so they never match here unless content says so.

export interface RedFlag extends ContentItem {
  text: string;
}

/** Version 1 Red Flags, signed off by Dr James Smith on 2026-12-10. */
const SIGNED_OFF_V1 = {
  version: 1,
  signOff: { status: "signed-off", by: "Dr James Smith", on: "2026-12-10", version: 1 },
} as const;

export const redFlags: readonly RedFlag[] = [
  { id: "fainting", ...SIGNED_OFF_V1, text: "You faint or feel like you are about to faint" },
  {
    id: "heavy-bleeding",
    ...SIGNED_OFF_V1,
    text: "You soak through a pad every hour for more than two hours",
  },
  {
    id: "unusual-pain",
    ...SIGNED_OFF_V1,
    text: "The pain is much worse than, or unlike, the pain you usually have",
  },
  { id: "pregnancy", ...SIGNED_OFF_V1, text: "You might be pregnant" },
  { id: "fever", ...SIGNED_OFF_V1, text: "You have a fever with the pain" },
];
