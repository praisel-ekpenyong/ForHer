import { PLACEHOLDER_V1, PLACEHOLDERS_ALLOWED, type ContentItem } from "./signOff.ts";

// Nigerian meals that may help on period days (#15; spec, story 80). Wellness
// only: food ideas, never treatment (ADR-0002).
//
// PLACEHOLDER wording, awaiting review by a nutritionist (spec, "Further
// notes"). For meals the nutritionist, not the clinician, signs off: put their
// name in `signOff.by`. Until then every meal stays inside
// `PLACEHOLDERS_ALLOWED ? … : …`, so production builds drop them entirely
// (signOff.ts). A signed-off meal moves outside the guard.

export interface Meal extends ContentItem {
  title: string;
  /** One short line on why it may help. */
  why: string;
}

export const meals: readonly Meal[] = PLACEHOLDERS_ALLOWED
  ? [
      {
        id: "pepper-soup",
        ...PLACEHOLDER_V1,
        title: "Pepper soup",
        why: "Warm and light, and easy to eat when you don't feel like a big meal.",
      },
      {
        id: "moi-moi",
        ...PLACEHOLDER_V1,
        title: "Moi moi",
        why: "Steamed beans: filling without being heavy.",
      },
      {
        id: "beans-and-plantain",
        ...PLACEHOLDER_V1,
        title: "Beans and plantain",
        why: "A hearty plate that keeps you going on a long day.",
      },
      {
        id: "efo-riro",
        ...PLACEHOLDER_V1,
        title: "Efo riro with fish",
        why: "Leafy greens and fish, with any swallow you like.",
      },
      {
        id: "pap-and-akara",
        ...PLACEHOLDER_V1,
        title: "Pap and akara",
        why: "A warm, gentle breakfast.",
      },
      {
        id: "fruit",
        ...PLACEHOLDER_V1,
        title: "Banana, orange or watermelon",
        why: "A light snack that also helps you drink enough.",
      },
    ]
  : [];
