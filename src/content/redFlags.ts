import { PLACEHOLDER_V1, type ContentItem } from "./signOff.ts";

// PLACEHOLDER list, awaiting review by a licensed Nigerian clinician (ADR-0002).

export interface RedFlag extends ContentItem {
  text: string;
}

export const redFlags: readonly RedFlag[] = [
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
];
