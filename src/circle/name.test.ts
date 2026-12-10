import { describe, expect, it } from "vitest";
import { MEMBER_NAME_MAX, memberNameFrom } from "./name.ts";

describe("memberNameFrom", () => {
  it("keeps a name as one trimmed line", () => {
    expect(memberNameFrom("  Aunty\nNgozi  ")).toBe("Aunty Ngozi");
  });

  it("refuses an empty name or one that is too long", () => {
    expect(memberNameFrom("   ")).toBeNull();
    expect(memberNameFrom("x".repeat(MEMBER_NAME_MAX + 1))).toBeNull();
    expect(memberNameFrom("x".repeat(MEMBER_NAME_MAX))).toHaveLength(MEMBER_NAME_MAX);
  });
});
