import { describe, expect, it } from "vitest";
import { bundled, shippable } from "./content.ts";

describe("Content sign-off (ADR-0002)", () => {
  it("leaves out an item that carries no sign-off marker", () => {
    const items = [
      { id: "heat", signOff: { status: "signed-off", by: "Dr A. Example", on: "2027-01-15" } },
      { id: "unreviewed" },
      { id: "breathing", signOff: { status: "placeholder" } },
      { id: "bad-marker", signOff: { status: "approved-ish" } },
    ];

    expect(shippable(items).map((item) => item.id)).toEqual(["heat", "breathing"]);
  });

  it("every bundled Comfort Mode item carries a sign-off marker", () => {
    const all = [
      ...bundled.painRelief,
      ...bundled.redFlags,
      ...bundled.hospitals,
      bundled.breathingGuide,
      bundled.hydration,
    ];

    expect(shippable(all)).toHaveLength(all.length);
  });
});
