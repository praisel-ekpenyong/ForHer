import { describe, expect, it } from "vitest";
import { GOOGLE_RETURN_PATH } from "../account/google.ts";
import { isProtectedPath, isValidPin } from "./appLock.ts";

describe("PIN (App Lock)", () => {
  it.each(["1234", "12345", "123456", "0000"])("accepts %s", (pin) => {
    expect(isValidPin(pin)).toBe(true);
  });

  it.each(["", "123", "1234567", "12a4", "12 34", " 1234", "1234 "])("rejects %r", (pin) => {
    expect(isValidPin(pin)).toBe(false);
  });
});

describe("which routes App Lock protects (issue #14; spec module 7)", () => {
  it("protects history and every other route except Comfort Mode, onboarding and the Acknowledgement page", () => {
    for (const path of ["/", "/account", "/meals", "/circle", "/circle/add", "/welcome", "/comfort/setup"]) {
      expect(isProtectedPath(path), path).toBe(true);
    }
  });

  it("never protects Comfort Mode — not even while locked", () => {
    expect(isProtectedPath("/comfort")).toBe(false);
  });

  it("never protects onboarding or the Acknowledgement page", () => {
    expect(isProtectedPath("/signup")).toBe(false);
    expect(isProtectedPath("/signin")).toBe(false);
    expect(isProtectedPath("/finish")).toBe(false);
    expect(isProtectedPath(GOOGLE_RETURN_PATH)).toBe(false);
    expect(isProtectedPath("/acknowledgement/some-token")).toBe(false);
    // The Acknowledgement page itself is the "On it" link a Circle Member
    // taps (issue #12): /on-it/<token>, the link issue #11's messages carry.
    expect(isProtectedPath("/on-it/some-token")).toBe(false);
    expect(isProtectedPath("/on-it")).toBe(false);
  });
});
