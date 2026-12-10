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

  it("ships the five pain-relief cards signed off for version 1 (#35)", () => {
    const production = shippable(bundled.painRelief, { allowPlaceholders: false });

    expect(production.map((item) => item.id)).toEqual(["heat", "positions", "breathing", "movement", "food"]);
    for (const item of production) {
      expect(item.version).toBe(1);
      expect(item.signOff).toEqual({ status: "signed-off", by: "Dr James Smith", on: "2026-12-10", version: 1 });
    }
  });

  it("ships the Red Flags signed off for version 1 by Dr James Smith (#8)", () => {
    const production = shippable(bundled.redFlags, { allowPlaceholders: false });

    expect(production.map((item) => item.id)).toEqual([
      "fainting",
      "heavy-bleeding",
      "unusual-pain",
      "pregnancy",
      "fever",
    ]);
    for (const item of production) {
      expect(item.version).toBe(1);
      expect(item.signOff).toEqual({ status: "signed-off", by: "Dr James Smith", on: "2026-12-10", version: 1 });
    }
  });

  it("still leaves the other Comfort Mode content out of a production build", () => {
    const productionBuild = { allowPlaceholders: false };

    expect(shippable(bundled.hospitals, productionBuild)).toEqual([]);
    expect(shippable([bundled.breathingGuide], productionBuild)).toEqual([]);
    expect(shippable([bundled.hydration], productionBuild)).toEqual([]);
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

describe("Meals (#15)", () => {
  it("every bundled meal carries a sign-off marker", () => {
    expect(bundled.meals.length).toBeGreaterThan(0);
    expect(shippable(bundled.meals, { allowPlaceholders: true })).toHaveLength(bundled.meals.length);
  });

  it("leaves every meal out of a production build until the nutritionist signs it off", () => {
    expect(shippable(bundled.meals, { allowPlaceholders: false })).toEqual([]);
  });
});
