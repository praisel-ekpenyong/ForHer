import { todayInNigeria, type CalendarDate } from "../account/age.ts";
import { cycleRules } from "./rules.ts";

/**
 * Period Prep (GLOSSARY): shortly before her Period Window opens, a discreet
 * notification that opens the Period Prep screen. This module is the pure
 * core of the daily server job (issue #16): given "now" and each User's
 * synced Logs, Profile cycle answers, Period Prep setting and push
 * subscriptions, it decides who gets a push today. Sending itself is
 * injected (`PushSender`), so tests record pushes instead of sending any,
 * and the Supabase Edge Function (supabase/functions/period-prep) supplies
 * the real Web Push (VAPID) sender.
 *
 * Like src/cycle/rules.ts it has no browser, storage or network imports of
 * its own beyond the pure modules it names, so the Edge Function can import
 * it (and the frozen rules it reuses verbatim) server-side. The supabase-js
 * client and the push library stay in the Edge Function wrapper.
 *
 * Nothing is sent when Period Prep is off, when she has no subscription,
 * when today is not her Period Prep date, or when her cycle is Irregular
 * (the rules then give no Period Prep date at all).
 */

/** One stored Web Push subscription, as in `push_subscriptions`. */
export interface PushSubscriptionRecord {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

/** What the job needs about one User. Synced Logs arrive as flow days only: a removed day is no flow day (ADR-0003: the cloud copy is the source of truth). */
export interface PeriodPrepUser {
  userId: string;
  periodPrepOn: boolean;
  typicalCycleLength: number | null;
  lastPeriodStart: CalendarDate | null;
  flowDays: readonly CalendarDate[];
  subscriptions: readonly PushSubscriptionRecord[];
}

/**
 * The notification she sees on her lock screen. Discreet by construction:
 * it never mentions periods (src/privacy/discreet.ts checks it in tests),
 * and it carries no health detail beyond opening Period Prep.
 */
export interface PeriodPrepNotification {
  title: string;
  body: string;
  url: string;
}

export const PERIOD_PREP_NOTIFICATION: PeriodPrepNotification = {
  title: "ForHer",
  body: "Your Comfort Mode is ready. Take a look when you can.",
  url: "/period-prep",
};

/** Sends one push to one subscription. The recorder in tests is a fake of this. */
export type PushSender = (
  subscription: PushSubscriptionRecord,
  notification: PeriodPrepNotification,
) => Promise<void>;

/** One subscription that should get today's Period Prep push. */
export interface PeriodPrepRecipient {
  userId: string;
  subscription: PushSubscriptionRecord;
}

/**
 * Who gets a Period Prep push at `now`: Users with Period Prep on whose
 * shared cycle rules (src/cycle/rules.ts, imported verbatim) put their
 * Period Prep date today in Nigeria, one entry per stored subscription.
 * An Irregular Cycle produces no Period Prep date, so she gets nothing.
 */
export function decidePeriodPrepRecipients(input: {
  now: Date;
  users: readonly PeriodPrepUser[];
}): PeriodPrepRecipient[] {
  const today = todayInNigeria(input.now);
  const recipients: PeriodPrepRecipient[] = [];
  for (const user of input.users) {
    if (!user.periodPrepOn) continue;
    const rules = cycleRules({
      flowDays: user.flowDays,
      typicalCycleLength: user.typicalCycleLength,
      lastPeriodStart: user.lastPeriodStart,
      today,
    });
    if (rules.irregular || rules.periodPrepDate !== today) continue;
    for (const subscription of user.subscriptions) {
      recipients.push({ userId: user.userId, subscription });
    }
  }
  return recipients;
}

export interface PeriodPrepJobResult {
  sent: readonly PeriodPrepRecipient[];
  failures: readonly { userId: string; endpoint: string }[];
}

/**
 * Runs one day of the job: decides the recipients at `now`, then sends each
 * the same discreet notification through `sendPush`. One failed push (for
 * example a subscription the push service has forgotten) is reported and
 * does not stop the rest.
 */
export async function runPeriodPrepJob(input: {
  now: Date;
  users: readonly PeriodPrepUser[];
  sendPush: PushSender;
}): Promise<PeriodPrepJobResult> {
  const sent: PeriodPrepRecipient[] = [];
  const failures: { userId: string; endpoint: string }[] = [];
  for (const recipient of decidePeriodPrepRecipients(input)) {
    try {
      await input.sendPush(recipient.subscription, PERIOD_PREP_NOTIFICATION);
      sent.push(recipient);
    } catch {
      failures.push({ userId: recipient.userId, endpoint: recipient.subscription.endpoint });
    }
  }
  return { sent, failures };
}
