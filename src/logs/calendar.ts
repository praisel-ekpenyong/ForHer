import { parseCalendarDate, type CalendarDate } from "../account/age.ts";

/** A month she is looking at on her calendar. `month` is 1 (January) to 12. */
export interface MonthRef {
  year: number;
  month: number;
}

const pad = (value: number) => String(value).padStart(2, "0");

const toDate = ({ year, month }: MonthRef): CalendarDate => `${year}-${pad(month)}`;

/** The month a calendar day belongs to. */
export function monthOf(date: CalendarDate): MonthRef {
  const parts = parseCalendarDate(date);
  if (!parts) throw new Error(`Not a calendar date: ${date}`);
  return { year: parts.year, month: parts.month };
}

/** The month `delta` months from `ref` (negative for earlier). */
export function addMonths(ref: MonthRef, delta: number): MonthRef {
  const total = ref.year * 12 + (ref.month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

/** Every day of the month, first to last. */
export function daysOfMonth(ref: MonthRef): CalendarDate[] {
  const next = addMonths(ref, 1);
  const lastDay = new Date(Date.UTC(next.year, next.month - 1, 0)).getUTCDate();
  return Array.from({ length: lastDay }, (_, index) => `${toDate(ref)}-${pad(index + 1)}`);
}

/**
 * Blank cells before the 1st in a Monday-first week: Monday is 0, Sunday 6,
 * so a month starting on Sunday has six blanks before it.
 */
export function leadingBlankDays(ref: MonthRef): number {
  const weekday = new Date(Date.UTC(ref.year, ref.month - 1, 1)).getUTCDay();
  return (weekday + 6) % 7;
}
