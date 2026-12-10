import { describe, expect, it } from "vitest";
import { localFormat, nigerianMobile } from "./phone.ts";

describe("nigerianMobile: the numbers she can add for a Circle Member", () => {
  it.each([
    ["0803 123 4567", "+2348031234567"],
    ["08031234567", "+2348031234567"],
    ["+234 803 123 4567", "+2348031234567"],
    ["234-803-123-4567", "+2348031234567"],
    ["(0703) 123-4567", "+2347031234567"],
    ["0901 234 5678", "+2349012345678"],
    ["0812 345 6789", "+2348123456789"],
    ["+234 (0) 803 123 4567", "+2348031234567"],
  ])("accepts %s as %s", (typed, expected) => {
    expect(nigerianMobile(typed)).toBe(expected);
  });

  it.each([
    ["", "nothing typed"],
    ["12345", "too short"],
    ["0803 123 45678", "too long"],
    ["0603 123 4567", "not a mobile prefix"],
    ["0800 123 4567", "a toll-free number"],
    ["0700 123 4567", "a premium-rate number"],
    ["09 123 4567", "a landline"],
    ["+44 7700 900123", "not a Nigerian number"],
    ["0803 123 456a", "has a letter"],
  ])("refuses %s (%s)", (typed) => {
    expect(nigerianMobile(typed)).toBeNull();
  });

  it("shows a stored number the way she would write it", () => {
    expect(localFormat("+2348031234567")).toBe("0803 123 4567");
  });
});
