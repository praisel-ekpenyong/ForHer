import { describe, expect, it } from "vitest";
import { en } from "../i18n/en.ts";
import { findIndiscreetWords } from "../privacy/discreet.ts";
import { PIN_LENGTH, isPin } from "./pin.ts";

describe("isPin: exactly six ASCII digits", () => {
  it("accepts six digits", () => {
    expect(PIN_LENGTH).toBe(6);
    expect(isPin("000000")).toBe(true);
    expect(isPin("123456")).toBe(true);
  });

  it("refuses anything else", () => {
    for (const typed of ["", "12345", "1234567", "12345a", "123 456", " 123456", "１２３４５６", "١٢٣٤٥٦"]) {
      expect(isPin(typed), typed).toBe(false);
    }
  });
});

/** Every string in a nested object. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(strings);
  return [];
}

describe("App Lock wording", () => {
  it("never says what ForHer is for, since anyone holding her phone can see it", () => {
    expect(strings(en.lock).flatMap(findIndiscreetWords)).toEqual([]);
  });

  it("never claims the lock encrypts her data (ADR-0009)", () => {
    const claims = strings(en.lock).filter((text) => /encrypt/i.test(text) && !/does not encrypt/i.test(text));
    expect(claims).toEqual([]);
  });
});
