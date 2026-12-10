import { PLACEHOLDER_V1, PLACEHOLDERS_ALLOWED, type ContentItem } from "./signOff.ts";

// Wellness only: no diagnosis, no medication doses, and nothing here starts
// with drugs (ADR-0002).
//
// The five pain-relief cards are signed off for version 1 by Dr James Smith
// on 2026-12-10 (#35, following #27), so they live outside the placeholder
// guard and ship in production. The breathing guide and hydration nudge are
// still PLACEHOLDER wording, awaiting review by a licensed Nigerian clinician
// (spec, "Further notes"): placeholders stay inside
// `PLACEHOLDERS_ALLOWED ? … : …` so production builds drop them entirely
// (signOff.ts). If signed-off wording changes, bump its version and put it
// back inside as a placeholder until signed off again.

/** Which drawn illustration a relief card shows (#27); rendered decorative-only. */
export type ReliefIllustrationId = "heat" | "positions" | "breathing" | "movement" | "food";

export interface ReliefTechnique extends ContentItem {
  illustration: ReliefIllustrationId;
  title: string;
  steps: readonly string[];
}

/** Version 1 pain-relief cards, signed off by Dr James Smith on 2026-12-10 (#35). */
const SIGNED_OFF_V1 = {
  version: 1,
  signOff: { status: "signed-off", by: "Dr James Smith", on: "2026-12-10", version: 1 },
} as const;

export const painRelief: readonly ReliefTechnique[] = [
  {
    id: "heat",
    ...SIGNED_OFF_V1,
    illustration: "heat",
    title: "Warmth on your belly",
    steps: [
      "Hold a hot water bottle or a warm cloth on your lower belly or back.",
      "Warm, not hot: wrap it in a towel so it can't burn your skin.",
      "Rest with it for 15 to 20 minutes.",
    ],
  },
  {
    id: "positions",
    ...SIGNED_OFF_V1,
    illustration: "positions",
    title: "A comfortable position",
    steps: [
      "Lie on your side and pull your knees up towards your chest.",
      "Or kneel and fold forward, resting your chest on a pillow.",
      "Stay as long as it feels good.",
    ],
  },
  {
    id: "breathing",
    ...SIGNED_OFF_V1,
    illustration: "breathing",
    title: "Slow breathing",
    steps: [
      "Breathe in slowly through your nose.",
      "Breathe out even more slowly through your mouth.",
      "Follow the breathing guide below for a few minutes.",
    ],
  },
  {
    id: "movement",
    ...SIGNED_OFF_V1,
    illustration: "movement",
    title: "Gentle movement",
    steps: [
      "If you can, take a slow walk around the room.",
      "Gently rock your hips side to side while standing or on all fours.",
      "Stop if it makes the pain worse.",
    ],
  },
  {
    id: "food",
    ...SIGNED_OFF_V1,
    illustration: "food",
    title: "Warm food and drink",
    steps: [
      "Have something warm, like pepper soup, pap or tea.",
      "Small, light meals can sit better than one heavy one.",
      "Go easy on very salty food and fizzy drinks.",
    ],
  },
];

export interface BreathingGuide extends ContentItem {
  title: string;
  breatheInSeconds: number;
  breatheOutSeconds: number;
}

export const breathingGuide: BreathingGuide | undefined = PLACEHOLDERS_ALLOWED
  ? {
      id: "breathing-guide",
      ...PLACEHOLDER_V1,
      title: "Breathe with me",
      breatheInSeconds: 4,
      breatheOutSeconds: 6,
    }
  : undefined;

export interface Nudge extends ContentItem {
  title: string;
  body: string;
}

export const hydration: Nudge | undefined = PLACEHOLDERS_ALLOWED
  ? {
      id: "hydration",
      ...PLACEHOLDER_V1,
      title: "Have some water",
      body: "Sip a glass of water now, and keep a bottle close by today.",
    }
  : undefined;
