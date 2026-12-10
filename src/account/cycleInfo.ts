import { EARLIEST_BIRTH_DATE, parseCalendarDate, type CalendarDate } from "./age.ts";

/**
 * What onboarding asks about her cycle (issue #5): when her last period
 * started and how long her cycle usually is, either of which she may not
 * know. Stored on her Profile (supabase/migrations/…_logs_and_cycle_info.sql,
 * typical cycle length between the bounds below), so later cycle rules can
 * start from what she told us at signup.
 */
export const TYPICAL_CYCLE_MIN_DAYS = 15;
export const TYPICAL_CYCLE_MAX_DAYS = 90;

/** Her answers, with null for "not sure" (or left blank). */
export interface CycleInfo {
  lastPeriodStart: CalendarDate | null;
  typicalCycleLength: number | null;
}

export function isTypicalCycleLength(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= TYPICAL_CYCLE_MIN_DAYS &&
    value <= TYPICAL_CYCLE_MAX_DAYS
  );
}

export type CycleInfoCheck = { ok: true; info: CycleInfo } | { ok: false };

/**
 * Her typed answers, or refusal. A date she does not remember counts as not
 * sure, whatever was typed. A remembered start must be a real date, not in
 * the future and not before 1900 (the server's bounds); a remembered length
 * must be a whole number of days between the plausible bounds above.
 */
export function cycleInfoCheck(
  answers: {
    lastPeriodStart: string;
    typicalCycleLength: string;
    lastPeriodUnknown: boolean;
    cycleLengthUnknown: boolean;
  },
  today: CalendarDate,
): CycleInfoCheck {
  let lastPeriodStart: CalendarDate | null = null;
  if (!answers.lastPeriodUnknown && answers.lastPeriodStart.trim() !== "") {
    const typed = answers.lastPeriodStart.trim();
    if (!parseCalendarDate(typed) || typed > today || typed < EARLIEST_BIRTH_DATE) return { ok: false };
    lastPeriodStart = typed;
  }

  let typicalCycleLength: number | null = null;
  if (!answers.cycleLengthUnknown && answers.typicalCycleLength.trim() !== "") {
    const typed = answers.typicalCycleLength.trim();
    if (!/^\d+$/.test(typed)) return { ok: false };
    const days = Number(typed);
    if (!isTypicalCycleLength(days)) return { ok: false };
    typicalCycleLength = days;
  }

  return { ok: true, info: { lastPeriodStart, typicalCycleLength } };
}
