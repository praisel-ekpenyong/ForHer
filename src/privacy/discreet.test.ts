import { describe, expect, it } from "vitest";
import { findIndiscreetWords } from "./discreet.ts";

describe("findIndiscreetWords: wording others might see never mentions periods", () => {
  it("finds nothing in a plain sign-in message", () => {
    expect(findIndiscreetWords("Your sign-in code is 123456. It works for one hour.")).toEqual([]);
  });

  it("finds period words whatever their case or ending", () => {
    expect(findIndiscreetWords("Track your PERIOD and menstrual cycle")).toEqual(["period", "menstrual", "cycle"]);
  });

  it("finds words about pads, bleeding, cramps, fertility and pregnancy", () => {
    expect(findIndiscreetWords("pads, bleeding, cramps, ovulation, fertile, pregnancy, tampons")).toEqual([
      "pads",
      "bleeding",
      "cramps",
      "ovulation",
      "fertile",
      "pregnancy",
      "tampons",
    ]);
  });

  it("doesn't flag ordinary words that merely contain one, like 'padlock' or 'recycle'", () => {
    expect(findIndiscreetWords("Use the padlock to recycle your bicycle")).toEqual([]);
  });
});
