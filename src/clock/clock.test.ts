import { describe, expect, it } from "vitest";
import { createControllableClock } from "./clock.ts";

describe("controllable clock", () => {
  it("reports the time it was set to, not the real time", () => {
    const clock = createControllableClock(new Date("2026-03-01T08:00:00Z"));

    expect(clock.now().toISOString()).toBe("2026-03-01T08:00:00.000Z");
  });

  it("moves forward by days and hours so a test can skip to Period Prep", () => {
    const clock = createControllableClock(new Date("2026-03-01T08:00:00Z"));

    clock.advanceBy({ days: 2, hours: 3 });

    expect(clock.now().toISOString()).toBe("2026-03-03T11:00:00.000Z");
  });

  it("can be set to a new moment", () => {
    const clock = createControllableClock(new Date("2026-03-01T08:00:00Z"));

    clock.set(new Date("2026-12-24T23:59:00Z"));

    expect(clock.now().toISOString()).toBe("2026-12-24T23:59:00.000Z");
  });

  it("hands out copies, so callers cannot change its time by mutating a Date", () => {
    const clock = createControllableClock(new Date("2026-03-01T08:00:00Z"));

    clock.now().setUTCFullYear(1999);

    expect(clock.now().toISOString()).toBe("2026-03-01T08:00:00.000Z");
  });
});
