/**
 * Health content is versioned static content bundled with the app (spec,
 * module 9). Each item records whether a licensed clinician has signed off
 * this version of it (ADR-0002). Until sign-off, items are marked as
 * placeholders and say so on screen.
 */
export type SignOff =
  /** `version` is the item version the clinician signed off. */
  | { status: "signed-off"; by: string; on: string; version: number }
  | { status: "placeholder" };

export interface ContentItem {
  id: string;
  /** Bumped whenever the wording changes, so a sign-off covers one version. */
  version: number;
  signOff: SignOff;
}

/** Version 1, awaiting clinician review. */
export const PLACEHOLDER_V1 = { version: 1, signOff: { status: "placeholder" } } as const;
