import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { parseCalendarDate, type CalendarDate } from "../account/age.ts";
import { db } from "../store/db.ts";
import { editTime, localChanges } from "../store/localChanges.ts";

/**
 * What she records about one day: her daily Log (issue #7, extending #5).
 * One Log per day: logging a day she has logged changes that Log. Written
 * here first; every change also goes to the Log outbox for src/sync to push,
 * so her Logs follow her to a new phone.
 *
 * A Log may hold pain, symptoms, mood, pain relief or notes with no flow:
 * a day she records something is a Log. A Log holding nothing at all is a
 * removal, kept only as a server tombstone so her other phones remove it
 * too. Pain relief is a yes/no only (ADR-0002): there is deliberately no
 * medication name or dose anywhere here, and ADR-0007 forbids
 * sexual-health fields anywhere, so neither can be added quietly.
 */
export const FLOW_LEVELS = ["light", "medium", "heavy", "very-heavy"] as const;
export type LogFlow = (typeof FLOW_LEVELS)[number];

export function isLogFlow(value: unknown): value is LogFlow {
  return typeof value === "string" && (FLOW_LEVELS as readonly string[]).includes(value);
}

/** Where it hurts, from the short preset list she picks from. */
export const PAIN_LOCATIONS = ["lower-abdomen", "lower-back", "head", "breasts", "legs", "elsewhere"] as const;
export type PainLocation = (typeof PAIN_LOCATIONS)[number];

export function isPainLocation(value: unknown): value is PainLocation {
  return typeof value === "string" && (PAIN_LOCATIONS as readonly string[]).includes(value);
}

/** Her mood for the day, from the short preset list she picks from. */
export const MOODS = ["low", "okay", "good"] as const;
export type LogMood = (typeof MOODS)[number];

export function isLogMood(value: unknown): value is LogMood {
  return typeof value === "string" && (MOODS as readonly string[]).includes(value);
}

/**
 * Preset symptoms she can pick quickly. These are ids only; their labels
 * live in src/i18n/en.ts. The Red Flag ids (`fever`, `fainting`,
 * `heavy-bleeding`, `unusual-pain`, `pregnancy`) deliberately use the same
 * ids as the Red Flag content (src/content/redFlags.ts) so logging one can
 * be spotted there (issue #8); keep the two lists in step. Custom symptoms
 * (src/logs/customSymptoms.ts) are picked by their uuid instead, and both
 * shapes fit the id pattern below.
 */
export const PRESET_SYMPTOM_IDS = [
  "headache",
  "nausea",
  "bloating",
  "breast-tenderness",
  "tiredness",
  "dizziness",
  "fever",
  "fainting",
  "heavy-bleeding",
  "unusual-pain",
  "pregnancy",
  "cravings",
  "diarrhoea",
  "constipation",
  "acne",
] as const;
export type PresetSymptomId = (typeof PRESET_SYMPTOM_IDS)[number];

export const PAIN_SCORE_MIN = 0;
export const PAIN_SCORE_MAX = 10;
/** Longest notes she can add to a day, in characters (the database agrees). */
export const NOTES_MAX = 1000;
/** Most symptoms on one day (the database agrees). */
export const SYMPTOM_IDS_MAX = 100;

/** Everything she can record about one day, besides the day itself. */
export interface LogDetails {
  flow: LogFlow | null;
  /** 0–10, or null when she did not record pain. */
  painScore: number | null;
  painLocations: PainLocation[];
  /** Preset symptom ids and her custom symptom ids. */
  symptomIds: string[];
  mood: LogMood | null;
  /** Whether she took pain relief: yes/no only, never which drug or dose. */
  painReliefTaken: boolean | null;
  notes: string | null;
}

export const EMPTY_LOG_DETAILS: LogDetails = {
  flow: null,
  painScore: null,
  painLocations: [],
  symptomIds: [],
  mood: null,
  painReliefTaken: null,
  notes: null,
};

/** Whether a Log holds nothing she recorded (so it is a removal). */
export function isEmptyLogDetails(details: LogDetails): boolean {
  // Through Partial: a Log stored before the full daily Log existed holds
  // only flow here, so its other fields may be missing entirely.
  const stored: Partial<LogDetails> = details;
  return (
    stored.flow == null &&
    stored.painScore == null &&
    (stored.painLocations?.length ?? 0) === 0 &&
    (stored.symptomIds?.length ?? 0) === 0 &&
    stored.mood == null &&
    stored.painReliefTaken == null &&
    stored.notes == null
  );
}

export interface Log extends LogDetails {
  /** Made on the phone that first logged this day, so it is the same on every phone. */
  id: string;
  /** The day she logged, `YYYY-MM-DD`. */
  date: CalendarDate;
  updatedAt: string;
}

/**
 * What she recorded, as it will be stored, or a thrown Error when a value
 * is one ForHer cannot store. Validation lives here so the calendar, sync
 * and the database all refuse the same things.
 */
export function normaliseLogDetails(details: LogDetails): LogDetails {
  // A Log written before the full daily Log existed (issue #5) holds only
  // flow; its missing fields count as recording nothing of those kinds.
  const stored: Partial<LogDetails> = details;
  const flow = stored.flow ?? null;
  const painScore = stored.painScore ?? null;
  const painLocations = stored.painLocations ?? [];
  const symptomIds = stored.symptomIds ?? [];
  const mood = stored.mood ?? null;
  const painReliefTaken = stored.painReliefTaken ?? null;
  if (flow !== null && !isLogFlow(flow)) {
    throw new Error(`Unknown flow: ${String(flow)}`);
  }
  if (
    painScore !== null &&
    (!Number.isInteger(painScore) || painScore < PAIN_SCORE_MIN || painScore > PAIN_SCORE_MAX)
  ) {
    throw new Error(`Unknown pain score: ${String(painScore)}`);
  }
  if (!Array.isArray(painLocations)) throw new Error(`Pain locations must be a list: ${String(painLocations)}`);
  for (const location of painLocations) {
    if (!isPainLocation(location)) throw new Error(`Unknown pain location: ${String(location)}`);
  }
  if (!Array.isArray(symptomIds)) throw new Error(`Symptoms must be a list: ${String(symptomIds)}`);
  if (symptomIds.length > SYMPTOM_IDS_MAX) {
    throw new Error(`Too many symptoms: ${symptomIds.length}`);
  }
  for (const symptomId of symptomIds) {
    // Preset slugs and custom symptom uuids alike: lowercase ids only.
    if (typeof symptomId !== "string" || !/^[a-z0-9-]{1,40}$/.test(symptomId)) {
      throw new Error(`Unknown symptom: ${symptomId}`);
    }
  }
  if (mood !== null && !isLogMood(mood)) {
    throw new Error(`Unknown mood: ${String(mood)}`);
  }
  if (painReliefTaken !== null && typeof painReliefTaken !== "boolean") {
    throw new Error(`Pain relief is yes or no only: ${String(painReliefTaken)}`);
  }
  let notes = stored.notes ?? null;
  if (notes !== null) {
    if (typeof notes !== "string") throw new Error(`Notes must be text: ${String(notes)}`);
    notes = notes.trim();
    if (notes === "") notes = null;
    // Code points on purpose: that's what Postgres `char_length` counts.
    // eslint-disable-next-line @typescript-eslint/no-misused-spread
    else if ([...notes].length > NOTES_MAX) throw new Error(`Notes too long: ${[...notes].length}`);
  }
  return {
    flow,
    painScore,
    painLocations: [...new Set(painLocations)],
    symptomIds: [...new Set(symptomIds)],
    mood,
    painReliefTaken,
    notes,
  };
}

/** Whether `date` is a real day she can log: today or earlier (Nigeria). */
export function isLoggableDate(date: CalendarDate, today: CalendarDate): boolean {
  return parseCalendarDate(date) !== null && date <= today;
}

export async function loadLogs(): Promise<Log[]> {
  return (await db.logs.orderBy("date").toArray()).sort((a, b) => a.date.localeCompare(b.date));
}

export async function loadLogForDate(date: CalendarDate): Promise<Log | undefined> {
  return db.logs.where("date").equals(date).first();
}

/**
 * Records everything about one day, replacing what she held for it. `now`
 * is when she made the change and `today` is today in Nigeria; a day that
 * has not happened yet is refused. Recording nothing removes the day.
 */
export async function saveLogForDate(
  date: CalendarDate,
  details: LogDetails,
  now: Date,
  today: CalendarDate,
): Promise<void> {
  const normalised = normaliseLogDetails(details);
  if (!isLoggableDate(date, today)) throw new Error(`Cannot log ${date}`);
  await db.transaction("rw", db.logs, db.logOutbox, async () => {
    await writeLogInTransaction(date, normalised, now);
  });
  localChanges.dispatchEvent(new Event("change"));
}

/** Writes one day's Log (or its removal) and its outbox entry. Call inside a transaction. */
async function writeLogInTransaction(date: CalendarDate, details: LogDetails, now: Date): Promise<void> {
  const stored = await loadLogForDateInTransaction(date);
  const id = stored?.id ?? crypto.randomUUID();
  const updatedAt = editTime(now, stored?.updatedAt);
  if (isEmptyLogDetails(details)) await db.logs.where("date").equals(date).delete();
  else await db.logs.put({ id, date, ...details, updatedAt });
  await db.logOutbox.put({ date, id, ...details, updatedAt });
}

/**
 * Changes only the fields in `patch` for one day, keeping the rest of what
 * she recorded. Clearing the last field she recorded removes the day.
 */
export async function updateLogForDate(
  date: CalendarDate,
  patch: Partial<LogDetails>,
  now: Date,
  today: CalendarDate,
): Promise<void> {
  if (!isLoggableDate(date, today)) throw new Error(`Cannot log ${date}`);
  await db.transaction("rw", db.logs, db.logOutbox, async () => {
    const stored = await loadLogForDateInTransaction(date);
    const current: LogDetails = stored ?? EMPTY_LOG_DETAILS;
    await writeLogInTransaction(date, normaliseLogDetails({ ...current, ...patch }), now);
  });
  localChanges.dispatchEvent(new Event("change"));
}

/**
 * Logs (or changes) the flow for one day, keeping anything else she
 * recorded about it. A day that has not happened yet is refused.
 */
export async function setFlowForDate(date: CalendarDate, flow: LogFlow, now: Date, today: CalendarDate): Promise<void> {
  if (!isLogFlow(flow)) throw new Error(`Unknown flow: ${String(flow)}`);
  await updateLogForDate(date, { flow }, now, today);
}

/**
 * Clears one day's flow. Anything else she recorded about the day stays;
 * a day holding nothing else is removed.
 */
export async function removeFlowForDate(date: CalendarDate, now: Date): Promise<void> {
  await db.transaction("rw", db.logs, db.logOutbox, async () => {
    const stored = await loadLogForDateInTransaction(date);
    const details: LogDetails = stored
      ? {
          flow: null,
          painScore: stored.painScore,
          painLocations: stored.painLocations,
          symptomIds: stored.symptomIds,
          mood: stored.mood,
          painReliefTaken: stored.painReliefTaken,
          notes: stored.notes,
        }
      : EMPTY_LOG_DETAILS;
    await writeLogInTransaction(date, details, now);
  });
  localChanges.dispatchEvent(new Event("change"));
}

/** Removes everything she recorded about one day. `now` is when she did it. */
export async function removeLogForDate(date: CalendarDate, now: Date): Promise<void> {
  await db.transaction("rw", db.logs, db.logOutbox, async () => {
    await writeLogInTransaction(date, EMPTY_LOG_DETAILS, now);
  });
  localChanges.dispatchEvent(new Event("change"));
}

async function loadLogForDateInTransaction(date: CalendarDate): Promise<Log | undefined> {
  return db.logs.where("date").equals(date).first();
}

/** Her Logs, kept current as she or sync changes them; undefined until storage answers. */
export function useLogs(): Log[] | undefined {
  const [logs, setLogs] = useState<Log[]>();
  useEffect(() => {
    const subscription = liveQuery(loadLogs).subscribe({
      next: setLogs,
      error: () => { setLogs([]); },
    });
    return () => { subscription.unsubscribe(); };
  }, []);
  return logs;
}
