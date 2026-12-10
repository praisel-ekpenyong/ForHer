import { describe, expect, it } from "vitest";
import { displayNameFrom } from "./displayName.ts";

describe("displayNameFrom: the name Circle Members see in her messages", () => {
  it("keeps the name she typed, without stray spaces", () => {
    expect(displayNameFrom("  Ada  ")).toBe("Ada");
  });

  it("is required: an empty or blank name can't be used", () => {
    expect(displayNameFrom("")).toBeNull();
    expect(displayNameFrom("   ")).toBeNull();
  });

  // It goes into the first line of SMS and WhatsApp messages, so a line break
  // could make a message say something she didn't write.
  it("joins a name split over lines or tabs into one line", () => {
    expect(displayNameFrom("Ada\n\tObi")).toBe("Ada Obi");
  });

  it("refuses a name longer than 40 characters", () => {
    expect(displayNameFrom("A".repeat(40))).toBe("A".repeat(40));
    expect(displayNameFrom("A".repeat(41))).toBeNull();
  });
});
