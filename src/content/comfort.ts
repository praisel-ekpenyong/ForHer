import { PLACEHOLDER_V1, PLACEHOLDERS_ALLOWED, type ContentItem } from "./signOff.ts";

// PLACEHOLDER wording, awaiting review by a licensed Nigerian clinician
// (spec, "Further notes"). Wellness only: no diagnosis, no medication doses,
// and nothing here starts with drugs (ADR-0002).
// Placeholders stay inside `PLACEHOLDERS_ALLOWED ? … : …` so production builds
// drop them entirely (signOff.ts). A signed-off item goes outside the guard;
// if its wording changes, it goes back inside as a placeholder until signed off again.

/** Which drawn illustration a relief card shows (#27); rendered decorative-only. */
export type ReliefIllustrationId = "heat" | "positions" | "breathing" | "movement" | "food";

export interface ReliefTechnique extends ContentItem {
  illustration: ReliefIllustrationId;
  title: string;
  steps: readonly string[];
}

export const painRelief: readonly ReliefTechnique[] = PLACEHOLDERS_ALLOWED
  ? [
      {
        id: "heat",
        ...PLACEHOLDER_V1,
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
        ...PLACEHOLDER_V1,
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
        ...PLACEHOLDER_V1,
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
        ...PLACEHOLDER_V1,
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
        ...PLACEHOLDER_V1,
        illustration: "food",
        title: "Warm food and drink",
        steps: [
          "Have something warm, like pepper soup, pap or tea.",
          "Small, light meals can sit better than one heavy one.",
          "Go easy on very salty food and fizzy drinks.",
        ],
      },
    ]
  : [];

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
