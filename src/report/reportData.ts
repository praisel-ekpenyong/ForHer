import { parseCalendarDate, type CalendarDate } from "../account/age.ts";
import type { PastCycle } from "../cycle/rules.ts";
import { en } from "../i18n/en.ts";
import type { CustomSymptom } from "../logs/customSymptoms.ts";
import { PRESET_SYMPTOM_IDS, type Log, type PresetSymptomId } from "../logs/logs.ts";

/**
 * The Doctor Report's contents (issue #17; GLOSSARY: a summary of her
 * cycles, symptoms and pain that she can choose to share with a healthcare
 * professional). Built on the phone from her local Logs, so it works
 * offline: what she picks here is what the PDF (pdf.ts) says, in words.
 *
 * The range is hers to pick. Only Logs and cycles starting inside it are
 * included; what she recorded outside it stays out however it is asked for.
 * Her symptom ids become the words she sees in the Log (preset names from
 * src/i18n/en.ts, her own custom symptom names); an id with no name any
 * more — a custom symptom she deleted after logging it — is kept as its
 * id rather than silently dropped, so the report never hides a day.
 */

/** The date range she picked for a Doctor Report, both days included. */
export interface DateRange {
  from: CalendarDate;
  to: CalendarDate;
}

/** One day of the report, in words: what she recorded, nothing she didn't. */
export interface ReportDay {
  date: CalendarDate;
  /** Flow in words ("Medium"), or null when she logged no flow that day. */
  flow: string | null;
  painScore: number | null;
  painLocations: string[];
  symptoms: string[];
  mood: string | null;
  painReliefTaken: boolean | null;
  notes: string | null;
}

export interface DoctorReport {
  from: CalendarDate;
  to: CalendarDate;
  displayName: string | null;
  /** The cycle length she told ForHer at sign-up, or null ("not sure"). */
  typicalCycleLength: number | null;
  /** Completed cycles starting inside the range, in date order. */
  cycles: PastCycle[];
  /** Days inside the range she logged flow for, in date order. */
  periodDays: CalendarDate[];
  /** Every logged day inside the range, in date order. */
  days: ReportDay[];
}

const DAY_MS = 86_400_000;

/** The calendar date `days` days after `date` (negative goes back). Throws if `date` is not a real day. */
export function addDays(date: CalendarDate, days: number): CalendarDate {
  const parsed = parseCalendarDate(date);
  if (!parsed) throw new Error(`Not a real calendar date: ${date}`);
  const moment = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day) + days * DAY_MS);
  return moment.toISOString().slice(0, 10);
}

function isPresetSymptom(id: string): id is PresetSymptomId {
  return (PRESET_SYMPTOM_IDS as readonly string[]).includes(id);
}

function symptomLabel(id: string, customById: ReadonlyMap<string, string>): string {
  if (isPresetSymptom(id)) return en.logs.symptomsList[id];
  return customById.get(id) ?? id;
}

/**
 * Her Doctor Report for `range`, from her Logs, her custom symptoms and
 * her completed cycles (src/cycle/rules.ts over all her flow days).
 * Throws when the range is not two real days with the first no later
 * than the second, so a report is never quietly about another period.
 */
export function buildDoctorReport(input: {
  range: DateRange;
  logs: readonly Log[];
  customSymptoms: readonly CustomSymptom[];
  cycles: readonly PastCycle[];
  displayName: string | null;
  typicalCycleLength: number | null;
}): DoctorReport {
  const { from, to } = input.range;
  if (!parseCalendarDate(from) || !parseCalendarDate(to) || from > to) {
    throw new Error(`Doctor Report range is not a real range: ${from} to ${to}`);
  }
  const customById = new Map(input.customSymptoms.map((symptom) => [symptom.id, symptom.name]));
  const inRange = [...input.logs]
    .filter((log) => log.date >= from && log.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));
  const days: ReportDay[] = inRange.map((log) => {
    // Logs from before the full daily Log hold only flow; missing fields
    // count as "she recorded nothing of that kind", as in logs.ts.
    const stored: Partial<Log> = log;
    return {
      date: log.date,
      flow: stored.flow ? en.logs.flows[stored.flow] : null,
      painScore: stored.painScore ?? null,
      painLocations: (stored.painLocations ?? []).map((location) => en.logs.painLocationsList[location]),
      symptoms: (stored.symptomIds ?? []).map((id) => symptomLabel(id, customById)),
      mood: stored.mood ? en.logs.moods[stored.mood] : null,
      painReliefTaken: stored.painReliefTaken ?? null,
      notes: stored.notes ?? null,
    };
  });
  return {
    from,
    to,
    displayName: input.displayName,
    typicalCycleLength: input.typicalCycleLength,
    cycles: input.cycles
      .filter((cycle) => cycle.start >= from && cycle.start <= to)
      .sort((a, b) => a.start.localeCompare(b.start)),
    periodDays: days.filter((day) => day.flow !== null).map((day) => day.date),
    days,
  };
}
