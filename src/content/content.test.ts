import { describe, expect, it } from "vitest";
import { bundled, shippable } from "./content.ts";

describe("Content sign-off (ADR-0002)", () => {
  const signedV1 = { status: "signed-off", by: "Dr A. Example", on: "2027-01-15", version: 1 };

  it("leaves out an item that carries no sign-off marker", () => {
    const items = [
      { id: "heat", version: 1, signOff: signedV1 },
      { id: "unreviewed", version: 1 },
      { id: "breathing", version: 1, signOff: { status: "placeholder" } },
      { id: "bad-marker", version: 1, signOff: { status: "approved-ish" } },
    ];

    expect(shippable(items, { allowPlaceholders: true }).map((item) => item.id)).toEqual(["heat", "breathing"]);
  });

  it("leaves out an item whose wording changed after it was signed off", () => {
    const items = [
      { id: "heat", version: 1, signOff: signedV1 },
      { id: "breathing", version: 2, signOff: signedV1 },
    ];

    expect(shippable(items, { allowPlaceholders: true }).map((item) => item.id)).toEqual(["heat"]);
  });

  it("leaves out placeholders unless this build allows them", () => {
    const items = [
      { id: "heat", version: 1, signOff: signedV1 },
      { id: "breathing", version: 1, signOff: { status: "placeholder" } },
    ];

    expect(shippable(items, { allowPlaceholders: false }).map((item) => item.id)).toEqual(["heat"]);
    expect(shippable(items, { allowPlaceholders: true }).map((item) => item.id)).toEqual(["heat", "breathing"]);
  });

  it("every bundled Comfort Mode item carries a sign-off marker", () => {
    const all = [
      ...bundled.painRelief,
      ...bundled.redFlags,
      ...bundled.hospitals,
      bundled.breathingGuide,
      bundled.hydration,
    ];

    expect(shippable(all, { allowPlaceholders: true })).toHaveLength(all.length);
  });
});
