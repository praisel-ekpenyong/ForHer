import { describe, expect, it } from "vitest";
import { i18n } from "../i18n/i18n.ts";
import {
  FREE_CIRCLE_MEMBERS,
  PLUS_MONTHLY_PRICE_LABEL,
  PLUS_MONTHLY_PRICE_NAIRA,
  PLUS_YEARLY_PRICE_LABEL,
  PLUS_YEARLY_PRICE_NAIRA,
  PLUS_YEARLY_SAVING_LABEL,
  PLUS_YEARLY_SAVING_NAIRA,
  canAddCircleMember,
} from "./features.ts";

describe("Circle Member limit (ADR-0004; spec, story 51)", () => {
  const free = { plusUnlocked: false };

  it("a free Support Circle holds up to three Circle Members", () => {
    expect(canAddCircleMember(0, free)).toBe(true);
    expect(canAddCircleMember(2, free)).toBe(true);
    expect(canAddCircleMember(3, free)).toBe(false);
  });

  it("the limit message states the free limit without claiming she has that many Circle Members", () => {
    // She may have more than the free limit (added during the pilot), so the
    // message must stay true whatever her count is.
    const message = i18n.t("circle.atLimit", { count: FREE_CIRCLE_MEMBERS });

    expect(message).toBe("A free Support Circle holds up to 3 people.");
    expect(message).not.toContain("has 3 people");
  });

  it("the Plus screen's planned prices are the decided constants (issue #20)", () => {
    expect(PLUS_MONTHLY_PRICE_NAIRA).toBe(4999);
    expect(PLUS_YEARLY_PRICE_NAIRA).toBe(24999);
    expect(PLUS_MONTHLY_PRICE_LABEL).toBe("₦4,999");
    expect(PLUS_YEARLY_PRICE_LABEL).toBe("₦24,999");
    // The saving the screen states is the true difference against
    // 12 monthly payments — ₦59,988 − ₦24,999 = ₦34,989.
    expect(PLUS_YEARLY_SAVING_NAIRA).toBe(34989);
    expect(PLUS_YEARLY_SAVING_LABEL).toBe("₦34,989");
  });

  it("with Plus unlocked there is no limit", () => {
    expect(canAddCircleMember(3, { plusUnlocked: true })).toBe(true);
    expect(canAddCircleMember(12, { plusUnlocked: true })).toBe(true);
  });
});
