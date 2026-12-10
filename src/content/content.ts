import { z } from "zod";
import { breathingGuide, hydration, painRelief } from "./comfort.ts";
import { hospitals } from "./hospitals.ts";
import { meals } from "./meals.ts";
import { redFlags } from "./redFlags.ts";
import type { ContentItem } from "./signOff.ts";

export type { ContentItem, SignOff } from "./signOff.ts";
import { PLACEHOLDERS_ALLOWED } from "./signOff.ts";

const SignOffMarker = z
  .object({
    version: z.number().int().positive(),
    signOff: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("signed-off"),
        by: z.string().min(1),
        on: z.iso.date(),
        version: z.number().int().positive(),
      }),
      z.object({ status: z.literal("placeholder") }),
    ]),
  })
  // A sign-off covers one version: changed wording needs signing off again.
  .refine((item) => item.signOff.status === "placeholder" || item.signOff.version === item.version);

/**
 * Only items signed off for their current version ship, plus placeholders
 * where the build allows them; anything else is left out.
 */
export function shippable<T>(items: readonly T[], build: { allowPlaceholders: boolean }): T[] {
  return items.filter((item) => {
    const marker = SignOffMarker.safeParse(item);
    if (!marker.success) return false;
    return marker.data.signOff.status === "signed-off" || build.allowPlaceholders;
  });
}

export function isPlaceholder(item: ContentItem): boolean {
  return item.signOff.status === "placeholder";
}

/** Everything bundled, before the sign-off check. Screens read `shipped`. */
export const bundled = { painRelief, redFlags, hospitals, breathingGuide, hydration, meals };

const thisBuild = { allowPlaceholders: PLACEHOLDERS_ALLOWED };

/** The health content this build shows: signed off, plus placeholders where the build allows them. */
export const shipped = {
  painRelief: shippable(bundled.painRelief, thisBuild),
  redFlags: shippable(bundled.redFlags, thisBuild),
  hospitals: shippable(bundled.hospitals, thisBuild),
  breathingGuide: shippable([bundled.breathingGuide], thisBuild)[0],
  hydration: shippable([bundled.hydration], thisBuild)[0],
  meals: shippable(bundled.meals, thisBuild),
};
