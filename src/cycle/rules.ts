/**
 * Cycle rules: her Period Window, her Irregular Cycle state, and whether a
 * recent cycle is worth mentioning to a doctor (issue #6).
 *
 * This is a deep module with a frozen contract for its callers:
 *
 * - Home (src/home/Home.tsx) renders its output.
 * - The Period Prep server job (issue #16) will import this file verbatim and
 *   run it server-side, where there is no browser. It therefore has **no
 *   imports at all**: no DOM, no Dexie, no Supabase, no i18n, no clock. The
 *   caller supplies "today" as a calendar date; a server caller computes
 *   today in Africa/Lagos itself. Do not add an import here without updating
 *   that job's plan.
 * - No fertility or ovulation prediction (ADR-0007): the output has no such
 *   fields, deliberately.
 *
 * Input (`CycleRulesInput`):
 * - `flowDays`: days she logged flow for, `YYYY-MM-DD`. Unsorted and
 *   duplicated days are tidied (deduped, sorted). Impossible dates, and days
 *   after `today`, are ignored. A day with no Log counts as no flow, so a gap
 *   in logging inside a period does not split it, but a long unlogged gap
 *   looks the same as a long gap with no flow: that is the honest limit of
 *   what Logs can say.
 * - `typicalCycleLength`: days, or null for "not sure". Values outside
 *   `TYPICAL_CYCLE_MIN_DAYS`..`TYPICAL_CYCLE_MAX_DAYS` (the Profile bounds in
 *   src/account/cycleInfo.ts and the database) count as "not sure".
 * - `lastPeriodStart`: the start she stated at sign-up (Profile), or null.
 *   It joins the logged period starts unless that day already has a Log:
 *   if she logged flow that day it is either the start as logged, or a day
 *   inside a logged period.
 * - `today`: a real `YYYY-MM-DD` date. Anything else is a caller bug and
 *   throws, rather than guessing.
 *
 * Output (`CycleRulesOutput`), always exactly these fields:
 * - `pastCycles`: completed cycles only (start to next start), in date
 *   order, each `{ start, lengthDays }`. The current cycle has no length yet
 *   and is not listed.
 * - `periodWindow`: `{ start, end }`, a range and never a single day, the
 *   likely start of her next period — or null when no honest range can be
 *   offered: no period start is known, she is not sure of her typical length
 *   with fewer than 3 completed cycles, or her cycle is irregular. A window
 *   in the past is reported as it was, not moved to today, so the Period
 *   Prep job can compare it with today itself.
 * - `irregular`: her recent cycles vary too much to predict confidently.
 * - `worthMentioningToDoctor`: a recent cycle outside the usual bounds. This
 *   is a gentle note, not a Red Flag (see GLOSSARY.md).
 * - `periodPrepDate`: `PERIOD_PREP_LEAD_DAYS` days before the window opens,
 *   or null when there is no window. The Period Prep job fires when today
 *   equals this date; nothing here sends anything.
 *
 * Rules (every threshold is a named constant below; a clinician confirms
 * them before the pilot):
 * - A new period starts on the first flow day after a run of at least
 *   `NEW_PERIOD_GAP_DAYS` days with no flow. (Flow 11 days after the last
 *   flow day means 10 flow-free days between them; flow 10 days later means
 *   9, and is the same period — spotting inside a gap does not restart it.)
 * - Fewer than `MIN_CYCLES_FOR_AVERAGE` completed cycles: the window is the
 *   latest start plus her stated typical length, ±
 *   `FEWER_THAN_THREE_CYCLES_BAND_DAYS` days.
 * - Otherwise: the latest start plus the average length of the last
 *   `RECENT_CYCLES` completed cycles (rounded to whole days), ±
 *   `MINIMUM_WINDOW_HALF_WIDTH_DAYS` plus half their range (rounded up), so
 *   the window widens as her recent cycles vary more.
 * - Irregular Cycle: when the shortest and longest of those recent cycles
 *   differ by more than `IRREGULAR_RANGE_DAYS` days. Confident prediction
 *   then stops: no window, no Period Prep date.
 * - Worth mentioning to a doctor: any of those recent cycles shorter than
 *   `DOCTOR_NOTE_MIN_DAYS` or longer than `DOCTOR_NOTE_MAX_DAYS` days.
 */

/** A calendar date as `YYYY-MM-DD`. Defined here, not imported, so this file stands alone for the server job. */
export type CalendarDate = string;

/** Flow-free days after which the next flow day starts a new period. */
export const NEW_PERIOD_GAP_DAYS = 10;
/** Completed cycles needed before logged lengths, not her stated length, anchor the window. */
export const MIN_CYCLES_FOR_AVERAGE = 3;
/** Half-width, in days, of the window when fewer than 3 cycles are completed. */
export const FEWER_THAN_THREE_CYCLES_BAND_DAYS = 4;
/** Narrowest half-width, in days, of the window from logged cycles. */
export const MINIMUM_WINDOW_HALF_WIDTH_DAYS = 4;
/** How many of the most recent completed cycles the rules look at. */
export const RECENT_CYCLES = 6;
/** Shortest-to-longest recent cycle spread above which the cycle is irregular. */
export const IRREGULAR_RANGE_DAYS = 9;
/** A recent cycle shorter than this is worth mentioning to a doctor. */
export const DOCTOR_NOTE_MIN_DAYS = 24;
/** A recent cycle longer than this is worth mentioning to a doctor. */
export const DOCTOR_NOTE_MAX_DAYS = 38;
/** Days before the Period Window opens that Period Prep is dated. */
export const PERIOD_PREP_LEAD_DAYS = 2;
/** Plausible stated typical cycle lengths; mirrors src/account/cycleInfo.ts and the database check. */
export const TYPICAL_CYCLE_MIN_DAYS = 15;
export const TYPICAL_CYCLE_MAX_DAYS = 90;

/** Everything the rules need. See the file header for what each field means. */
export interface CycleRulesInput {
  flowDays: readonly CalendarDate[];
  typicalCycleLength: number | null;
  lastPeriodStart: CalendarDate | null;
  today: CalendarDate;
}

/** One completed cycle: the day it started and how many days until the next start. */
export interface PastCycle {
  start: CalendarDate;
  lengthDays: number;
}

/** The range of days her next period is likely to start. Always a range, never a single day. */
export interface PeriodWindow {
  start: CalendarDate;
  end: CalendarDate;
}

/** The frozen result Home and the Period Prep server job consume. */
export interface CycleRulesOutput {
  pastCycles: readonly PastCycle[];
  periodWindow: PeriodWindow | null;
  irregular: boolean;
  worthMentioningToDoctor: boolean;
  periodPrepDate: CalendarDate | null;
}

const DAY_MS = 86_400_000;

/** Days since the epoch for a real `YYYY-MM-DD` date, or null if it is not one. */
function epochDays(date: CalendarDate): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const moment = new Date(Date.UTC(year, month - 1, day));
  const exists =
    moment.getUTCFullYear() === year && moment.getUTCMonth() === month - 1 && moment.getUTCDate() === day;
  return exists ? moment.getTime() / DAY_MS : null;
}

function dateOf(days: number): CalendarDate {
  return new Date(days * DAY_MS).toISOString().slice(0, 10);
}

function isTypicalCycleLength(value: number | null): value is number {
  return (
    value !== null &&
    Number.isInteger(value) &&
    value >= TYPICAL_CYCLE_MIN_DAYS &&
    value <= TYPICAL_CYCLE_MAX_DAYS
  );
}

/**
 * The cycle rules. Pure: same input, same output, no clock, no I/O, no
 * mutation of the input. See the file header for the contract.
 */
export function cycleRules(input: CycleRulesInput): CycleRulesOutput {
  const today = epochDays(input.today);
  if (today === null) throw new Error(`today must be a YYYY-MM-DD date, got ${input.today}`);

  // Her flow days, tidied: real days up to today, deduped, in order.
  const flowDays = [...new Set(input.flowDays.filter((date) => {
    const days = epochDays(date);
    return days !== null && days <= today;
  }))].sort();

  // Period starts: the first flow day, and each first flow day after a run
  // of at least NEW_PERIOD_GAP_DAYS flow-free days.
  const starts: number[] = [];
  let lastFlowDay: number | null = null;
  for (const date of flowDays) {
    const days = epochDays(date);
    if (days === null) continue;
    if (lastFlowDay === null || days - lastFlowDay > NEW_PERIOD_GAP_DAYS) starts.push(days);
    lastFlowDay = days;
  }

  // The start she stated at sign-up joins as a start of its own, unless she
  // logged flow that day (then logging already says what that day was).
  if (input.lastPeriodStart !== null && !flowDays.includes(input.lastPeriodStart)) {
    const stated = epochDays(input.lastPeriodStart);
    if (stated !== null && stated <= today) {
      starts.push(stated);
      starts.sort((a, b) => a - b);
    }
  }

  const pastCycles: PastCycle[] = [];
  for (let index = 0; index + 1 < starts.length; index += 1) {
    const start = starts[index];
    const next = starts[index + 1];
    if (start !== undefined && next !== undefined) {
      pastCycles.push({ start: dateOf(start), lengthDays: next - start });
    }
  }

  const recent = pastCycles.slice(-RECENT_CYCLES).map((cycle) => cycle.lengthDays);
  const shortest = recent.length > 0 ? Math.min(...recent) : null;
  const longest = recent.length > 0 ? Math.max(...recent) : null;
  const irregular =
    shortest !== null && longest !== null && longest - shortest > IRREGULAR_RANGE_DAYS;
  const worthMentioningToDoctor = recent.some(
    (lengthDays) => lengthDays < DOCTOR_NOTE_MIN_DAYS || lengthDays > DOCTOR_NOTE_MAX_DAYS,
  );

  let periodWindow: PeriodWindow | null = null;
  let periodPrepDate: CalendarDate | null = null;
  const latestStart = starts.at(-1);
  if (latestStart !== undefined && !irregular) {
    let centre: number | null = null;
    let halfWidth: number | null = null;
    if (pastCycles.length < MIN_CYCLES_FOR_AVERAGE) {
      if (isTypicalCycleLength(input.typicalCycleLength)) {
        centre = latestStart + input.typicalCycleLength;
        halfWidth = FEWER_THAN_THREE_CYCLES_BAND_DAYS;
      }
    } else if (shortest !== null && longest !== null && recent.length > 0) {
      const average = recent.reduce((total, lengthDays) => total + lengthDays, 0) / recent.length;
      centre = latestStart + Math.round(average);
      halfWidth = MINIMUM_WINDOW_HALF_WIDTH_DAYS + Math.ceil((longest - shortest) / 2);
    }
    if (centre !== null && halfWidth !== null) {
      periodWindow = { start: dateOf(centre - halfWidth), end: dateOf(centre + halfWidth) };
      periodPrepDate = dateOf(centre - halfWidth - PERIOD_PREP_LEAD_DAYS);
    }
  }

  return { pastCycles, periodWindow, irregular, worthMentioningToDoctor, periodPrepDate };
}
