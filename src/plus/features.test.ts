import { describe, expect, it } from "vitest";
import { PILOT_FEATURES, canAddCircleMember } from "./features.ts";

describe("Circle Member limit (ADR-0004; spec, story 51)", () => {
  const free = { plusUnlocked: false };

  it("a free Support Circle holds up to three Circle Members", () => {
    expect(canAddCircleMember(0, free)).toBe(true);
    expect(canAddCircleMember(2, free)).toBe(true);
    expect(canAddCircleMember(3, free)).toBe(false);
  });

  it("with Plus unlocked there is no limit", () => {
    expect(canAddCircleMember(3, { plusUnlocked: true })).toBe(true);
    expect(canAddCircleMember(12, { plusUnlocked: true })).toBe(true);
  });

  it("Plus is unlocked for everyone during the pilot (spec, story 95)", () => {
    expect(PILOT_FEATURES.plusUnlocked).toBe(true);
  });
});
