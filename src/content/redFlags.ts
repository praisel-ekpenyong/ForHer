import type { ContentItem } from "./content.ts";

// PLACEHOLDER list, awaiting review by a licensed Nigerian clinician (ADR-0002).

export interface RedFlag extends ContentItem {
  text: string;
}

export const redFlags: readonly RedFlag[] = [
  { id: "fainting", version: 1, signOff: { status: "placeholder" }, text: "You faint or feel like you are about to faint" },
  {
    id: "heavy-bleeding",
    version: 1,
    signOff: { status: "placeholder" },
    text: "You soak through a pad every hour for more than two hours",
  },
  {
    id: "unusual-pain",
    version: 1,
    signOff: { status: "placeholder" },
    text: "The pain is much worse than, or unlike, your usual period pain",
  },
  { id: "pregnancy", version: 1, signOff: { status: "placeholder" }, text: "You might be pregnant" },
  { id: "fever", version: 1, signOff: { status: "placeholder" }, text: "You have a fever with the pain" },
];
