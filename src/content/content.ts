import { z } from "zod";
import { breathingGuide, hydration, painRelief } from "./comfort.ts";
import { hospitals } from "./hospitals.ts";
import { redFlags } from "./redFlags.ts";
import type { ContentItem } from "./signOff.ts";

export type { ContentItem, SignOff } from "./signOff.ts";

const SignOffMarker = z.object({
  signOff: z.discriminatedUnion("status", [
    z.object({ status: z.literal("signed-off"), by: z.string().min(1), on: z.iso.date() }),
    z.object({ status: z.literal("placeholder") }),
  ]),
});

/** Only items that carry a valid sign-off marker ship; anything else is left out. */
export function shippable<T>(items: readonly T[]): T[] {
  return items.filter((item) => SignOffMarker.safeParse(item).success);
}

export function isPlaceholder(item: ContentItem): boolean {
  return item.signOff.status === "placeholder";
}

/** Everything bundled, before the sign-off check. Screens read `shippable(...)` of these. */
export const bundled = { painRelief, redFlags, hospitals, breathingGuide, hydration };
