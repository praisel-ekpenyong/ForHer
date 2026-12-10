/** ForHer is for adults (spec, stories 4 and 5). */
export const ADULT_AGE = 18;

/** The earliest date of birth the server accepts (`complete_signup`). */
export const EARLIEST_BIRTH_DATE = "1900-01-01";

/** A calendar date as `YYYY-MM-DD`, the format of `<input type="date">`. */
export type CalendarDate = string;

interface Ymd {
  year: number;
  month: number;
  day: number;
}

/** The date's parts, or null if it isn't a real `YYYY-MM-DD` date (30 February is not). */
export function parseCalendarDate(date: CalendarDate): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const roundTrip = new Date(Date.UTC(year, month - 1, day));
  const exists =
    roundTrip.getUTCFullYear() === year && roundTrip.getUTCMonth() === month - 1 && roundTrip.getUTCDate() === day;
  return exists ? { year, month, day } : null;
}

// en-CA formats dates as YYYY-MM-DD.
const nigerianDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar date in Nigeria at `moment` (from the Clock), whatever the phone's time zone. */
export function todayInNigeria(moment: Date): CalendarDate {
  return nigerianDate.format(moment);
}

export type AgeCheck = "adult" | "under-18" | "invalid";

/**
 * Whether someone born on `dateOfBirth` is 18 or older on `today`. A 29
 * February birthday falls on 1 March in other years, and a date before 1900
 * is not a date of birth: the same rules the database uses
 * (`complete_signup`), so the app and the server always agree.
 */
export function ageCheck(dateOfBirth: CalendarDate, today: CalendarDate): AgeCheck {
  const born = parseCalendarDate(dateOfBirth);
  const now = parseCalendarDate(today);
  if (!born || !now || dateOfBirth > today || dateOfBirth < EARLIEST_BIRTH_DATE) return "invalid";
  const hadBirthdayThisYear = now.month > born.month || (now.month === born.month && now.day >= born.day);
  const age = now.year - born.year - (hadBirthdayThisYear ? 0 : 1);
  return age >= ADULT_AGE ? "adult" : "under-18";
}
