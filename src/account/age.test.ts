import { describe, expect, it } from "vitest";
import { ageCheck, todayInNigeria } from "./age.ts";

describe("todayInNigeria", () => {
  it("is already the next day in Lagos at 23:30 UTC", () => {
    expect(todayInNigeria(new Date("2026-12-09T23:30:00Z"))).toBe("2026-12-10");
  });

  it("is still the same day in Lagos at 22:59 UTC", () => {
    expect(todayInNigeria(new Date("2026-12-09T22:59:00Z"))).toBe("2026-12-09");
  });
});

describe("ageCheck: ForHer is for women aged 18 and over", () => {
  it("lets her in on her 18th birthday", () => {
    expect(ageCheck("2008-12-10", "2026-12-10")).toBe("adult");
  });

  it("turns her away the day before her 18th birthday", () => {
    expect(ageCheck("2008-12-11", "2026-12-10")).toBe("under-18");
  });

  it("counts a 29 February birthday as 1 March in years without one", () => {
    expect(ageCheck("2008-02-29", "2026-02-28")).toBe("under-18");
    expect(ageCheck("2008-02-29", "2026-03-01")).toBe("adult");
  });

  it("refuses a date of birth that is in the future", () => {
    expect(ageCheck("2027-01-01", "2026-12-10")).toBe("invalid");
  });

  it("refuses a date before 1900, as the server does", () => {
    expect(ageCheck("1899-12-31", "2026-12-10")).toBe("invalid");
    expect(ageCheck("0199-05-05", "2026-12-10")).toBe("invalid");
    expect(ageCheck("1900-01-01", "2026-12-10")).toBe("adult");
  });

  it("refuses a date that doesn't exist or isn't a date", () => {
    expect(ageCheck("2001-02-30", "2026-12-10")).toBe("invalid");
    expect(ageCheck("", "2026-12-10")).toBe("invalid");
    expect(ageCheck("10/12/2001", "2026-12-10")).toBe("invalid");
  });
});
