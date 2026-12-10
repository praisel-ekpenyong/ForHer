import { z } from "zod";
import { breathingGuide, hydration, painRelief } from "./comfort.ts";
import { hospitals } from "./hospitals.ts";
import { redFlags } from "./redFlags.ts";
import type { ContentItem } from "./signOff.ts";

export type { ContentItem, SignOff } from "./signOff.ts";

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
 * Whether this build may show placeholder content. Off unless the build says
 * so (dev, e2e and PR previews do), so production never ships unreviewed
 * health content by accident (ADR-0002).
 */
export const PLACEHOLDERS_ALLOWED = import.meta.env.VITE_ALLOW_PLACEHOLDERS === "true";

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

/** Everything bundled, before the sign-off check. Screens read `shippable(...)` of these. */
export const bundled = { painRelief, redFlags, hospitals, breathingGuide, hydration };
