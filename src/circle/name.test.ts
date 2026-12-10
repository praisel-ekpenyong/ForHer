import { describe, expect, it } from "vitest";
import { CIRCLE_MEMBER_NAME_MAX, circleMemberNameFrom } from "./name.ts";

describe("circleMemberNameFrom", () => {
  it("keeps a name as one trimmed line", () => {
    expect(circleMemberNameFrom("  Aunty\nNgozi  ")).toBe("Aunty Ngozi");
  });

  it("refuses an empty name or one that is too long", () => {
    expect(circleMemberNameFrom("   ")).toBeNull();
    expect(circleMemberNameFrom("x".repeat(CIRCLE_MEMBER_NAME_MAX + 1))).toBeNull();
    expect(circleMemberNameFrom("x".repeat(CIRCLE_MEMBER_NAME_MAX))).toHaveLength(CIRCLE_MEMBER_NAME_MAX);
  });
});
