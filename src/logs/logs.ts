import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { parseCalendarDate, type CalendarDate } from "../account/age.ts";
import { db } from "../store/db.ts";
import { editTime, localChanges } from "../store/localChanges.ts";

/**
 * Her period day Logs on this phone (issue #5). One Log per day: logging a
 * day she has logged changes that Log. Written here first; every change also
 * goes to the Log outbox for src/sync to push, so her period days follow her
 * to a new phone. A Log holds only the day and its flow: no other fields are
 * added here (later tickets add pain and symptoms to the same day's Log, and
 * ADR-0007 forbids sexual-health fields anywhere).
 */
export const FLOW_LEVELS = ["light", "medium", "heavy", "very-heavy"] as const;
export type LogFlow = (typeof FLOW_LEVELS)[number];

export function isLogFlow(value: unknown): value is LogFlow {
  return typeof value === "string" && (FLOW_LEVELS as readonly string[]).includes(value);
}

export interface Log {
  /** Made on the phone that first logged this day, so it is the same on every phone. */
  id: string;
  /** The day she logged, `YYYY-MM-DD`. */
  date: CalendarDate;
  flow: LogFlow;
  updatedAt: string;
}

/** Whether `date` is a real day she can log flow for: today or earlier (Nigeria). */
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
 * Logs (or changes) the flow for one day. `now` is when she made the change
 * and `today` is today in Nigeria; a day that has not happened yet is refused.
 */
export async function setFlowForDate(date: CalendarDate, flow: LogFlow, now: Date, today: CalendarDate): Promise<void> {
  if (!isLogFlow(flow)) throw new Error(`Unknown flow: ${String(flow)}`);
  if (!isLoggableDate(date, today)) throw new Error(`Cannot log flow for ${date}`);
  await db.transaction("rw", db.logs, db.logOutbox, async () => {
    const stored = await loadLogForDateInTransaction(date);
    const id = stored?.id ?? crypto.randomUUID();
    const updatedAt = editTime(now, stored?.updatedAt);
    await db.logs.put({ id, date, flow, updatedAt });
    await db.logOutbox.put({ date, id, flow, updatedAt });
  });
  localChanges.dispatchEvent(new Event("change"));
}

/** Removes the flow logged for one day. `now` is when she did it. */
export async function removeFlowForDate(date: CalendarDate, now: Date): Promise<void> {
  await db.transaction("rw", db.logs, db.logOutbox, async () => {
    const stored = await loadLogForDateInTransaction(date);
    const updatedAt = editTime(now, stored?.updatedAt);
    // A day never logged on this phone still needs a tombstone for the others.
    const id = stored?.id ?? crypto.randomUUID();
    await db.logs.where("date").equals(date).delete();
    await db.logOutbox.put({ date, id, flow: null, updatedAt });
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
