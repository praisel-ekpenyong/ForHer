import { PLACEHOLDER_V1, PLACEHOLDERS_ALLOWED, type ContentItem } from "./signOff.ts";

// PLACEHOLDER list, awaiting review by a licensed Nigerian clinician (ADR-0002).
// Placeholders stay inside `PLACEHOLDERS_ALLOWED ? … : …` so production builds
// drop them entirely (signOff.ts). A signed-off item goes outside the guard;
// if its wording changes, it goes back inside as a placeholder until signed off again.
//
// Each `id` is also a preset symptom id in a Log (src/logs/logs.ts): logging
// that symptom matches this Red Flag (issue #8). Keep the two lists in step —
// src/logs/redFlagGuidance.test.ts checks it. Custom symptoms use made-up
// ids, so they never match here unless content says so.

export interface RedFlag extends ContentItem {
  text: string;
}

export const redFlags: readonly RedFlag[] = PLACEHOLDERS_ALLOWED
  ? [
      { id: "fainting", ...PLACEHOLDER_V1, text: "You faint or feel like you are about to faint" },
      {
        id: "heavy-bleeding",
        ...PLACEHOLDER_V1,
        text: "You soak through a pad every hour for more than two hours",
      },
      {
        id: "unusual-pain",
        ...PLACEHOLDER_V1,
        text: "The pain is much worse than, or unlike, the pain you usually have",
      },
      { id: "pregnancy", ...PLACEHOLDER_V1, text: "You might be pregnant" },
      { id: "fever", ...PLACEHOLDER_V1, text: "You have a fever with the pain" },
    ]
  : [];
