import { describe, expect, it } from "vitest";
import { cycleInfoCheck } from "./cycleInfo.ts";

const today = "2026-12-10";

describe("cycleInfoCheck: what onboarding asks about her last period", () => {
  it("keeps when her last period started and her usual cycle length", () => {
    expect(
      cycleInfoCheck(
        { lastPeriodStart: "2026-11-20", typicalCycleLength: "28", lastPeriodUnknown: false, cycleLengthUnknown: false },
        today,
      ),
    ).toEqual({ ok: true, info: { lastPeriodStart: "2026-11-20", typicalCycleLength: 28 } });
  });

  it("lets her say she is not sure about either answer", () => {
    expect(
      cycleInfoCheck(
        { lastPeriodStart: "2026-11-20", typicalCycleLength: "28", lastPeriodUnknown: true, cycleLengthUnknown: true },
        today,
      ),
    ).toEqual({ ok: true, info: { lastPeriodStart: null, typicalCycleLength: null } });
  });

  it("lets her leave either answer blank", () => {
    expect(
      cycleInfoCheck(
        { lastPeriodStart: "", typicalCycleLength: "", lastPeriodUnknown: false, cycleLengthUnknown: false },
        today,
      ),
    ).toEqual({ ok: true, info: { lastPeriodStart: null, typicalCycleLength: null } });
  });

  it("refuses a last period start in the future, or a date that does not exist", () => {
    for (const lastPeriodStart of ["2026-12-11", "2026-02-30", "20/11/2026"]) {
      expect(
        cycleInfoCheck(
          { lastPeriodStart, typicalCycleLength: "28", lastPeriodUnknown: false, cycleLengthUnknown: false },
          today,
        ),
        lastPeriodStart,
      ).toEqual({ ok: false });
    }
  });

  it("accepts a last period that started today", () => {
    expect(
      cycleInfoCheck(
        { lastPeriodStart: today, typicalCycleLength: "", lastPeriodUnknown: false, cycleLengthUnknown: false },
        today,
      ),
    ).toEqual({ ok: true, info: { lastPeriodStart: today, typicalCycleLength: null } });
  });

  it("refuses cycle lengths that are not a whole number of days in a plausible range", () => {
    for (const typicalCycleLength of ["14", "91", "28.5", "abc", "-28", "0"]) {
      expect(
        cycleInfoCheck(
          { lastPeriodStart: "", typicalCycleLength, lastPeriodUnknown: false, cycleLengthUnknown: false },
          today,
        ),
        typicalCycleLength,
      ).toEqual({ ok: false });
    }
  });

  it("accepts the shortest and longest plausible cycle lengths", () => {
    for (const typicalCycleLength of [15, 90]) {
      expect(
        cycleInfoCheck(
          { lastPeriodStart: "", typicalCycleLength: String(typicalCycleLength), lastPeriodUnknown: false, cycleLengthUnknown: false },
          today,
        ),
      ).toEqual({ ok: true, info: { lastPeriodStart: null, typicalCycleLength } });
    }
  });
});
