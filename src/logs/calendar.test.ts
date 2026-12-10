import { describe, expect, it } from "vitest";
import { addMonths, daysOfMonth, leadingBlankDays, monthOf } from "./calendar.ts";

describe("the period calendar's months", () => {
  it("lists every day of the month she is looking at", () => {
    const days = daysOfMonth({ year: 2026, month: 12 });
    expect(days).toHaveLength(31);
    expect(days[0]).toBe("2026-12-01");
    expect(days.at(-1)).toBe("2026-12-31");
  });

  it("knows February in a leap year", () => {
    expect(daysOfMonth({ year: 2028, month: 2 }).at(-1)).toBe("2028-02-29");
    expect(daysOfMonth({ year: 2026, month: 2 }).at(-1)).toBe("2026-02-28");
  });

  it("moves to the month before and after, across year ends", () => {
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(addMonths({ year: 2026, month: 6 }, -6)).toEqual({ year: 2025, month: 12 });
  });

  it("finds the month a day belongs to", () => {
    expect(monthOf("2026-12-10")).toEqual({ year: 2026, month: 12 });
  });

  it("starts the first week on Monday, as calendars here do", () => {
    // 10 December 2026 is a Thursday, and 1 December 2026 a Tuesday: one blank (Monday 30 November).
    expect(leadingBlankDays({ year: 2026, month: 12 })).toBe(1);
    // 1 June 2026 is a Monday: no blanks.
    expect(leadingBlankDays({ year: 2026, month: 6 })).toBe(0);
  });
});
