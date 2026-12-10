import { describe, expect, it } from "vitest";
import { findIndiscreetWords } from "../privacy/discreet.ts";
import {
  PERIOD_PREP_NOTIFICATION,
  decidePeriodPrepRecipients,
  runPeriodPrepJob,
  type PeriodPrepUser,
  type PushSubscriptionRecord,
} from "./periodPrep.ts";

// Period Prep job (issue #16): the shared cycle rules decide whose Period
// Prep date today is; the job sends nothing to anyone else. "Now" is a
// parameter and push-sending is injected, so these tests need no server,
// no browser and no real push service. Expected dates are literals worked
// out from src/cycle/rules.ts by hand (see its test table):
// - One logged period starting 2026-11-20 plus a stated 28-day length:
//   window 2026-12-14..2026-12-22, Period Prep date 2026-12-12.
// - Periods 2026-09-01, 2026-09-25, 2026-10-29, 2026-11-26: recent cycles
//   24, 34, 28 days, spread 10 > 9, so Irregular Cycle and no date at all.

const subscription = (endpoint: string): PushSubscriptionRecord => ({
  endpoint,
  keys: { p256dh: "p256dh-key", auth: "auth-key" },
});

const regularUser = (overrides: Partial<PeriodPrepUser> = {}): PeriodPrepUser => ({
  userId: "user-1",
  periodPrepOn: true,
  typicalCycleLength: 28,
  lastPeriodStart: null,
  flowDays: ["2026-11-20", "2026-11-21", "2026-11-22"],
  subscriptions: [subscription("https://push.example/one")],
  ...overrides,
});

const irregularUser = (overrides: Partial<PeriodPrepUser> = {}): PeriodPrepUser => ({
  userId: "user-2",
  periodPrepOn: true,
  typicalCycleLength: 28,
  lastPeriodStart: null,
  flowDays: [
    "2026-09-01", "2026-09-02", "2026-09-03",
    "2026-09-25", "2026-09-26", "2026-09-27",
    "2026-10-29", "2026-10-30", "2026-10-31",
    "2026-11-26", "2026-11-27", "2026-11-28",
  ],
  subscriptions: [subscription("https://push.example/two")],
  ...overrides,
});

/** 2026-12-12 in Nigeria (UTC+1): a Period Prep date for `regularUser`. */
const prepDayMorning = new Date("2026-12-12T08:00:00Z");

describe("Period Prep job (issue #16)", () => {
  it("sends a push on her Period Prep date, to each of her subscriptions", async () => {
    const sent: { endpoint: string; title: string; body: string; url: string }[] = [];
    const user = regularUser({
      subscriptions: [subscription("https://push.example/one"), subscription("https://push.example/phone-two")],
    });

    const result = await runPeriodPrepJob({
      now: prepDayMorning,
      users: [user],
      sendPush: (record, notification) => {
        sent.push({ endpoint: record.endpoint, ...notification });
        return Promise.resolve();
      },
    });

    expect(sent.map((entry) => entry.endpoint)).toEqual([
      "https://push.example/one",
      "https://push.example/phone-two",
    ]);
    expect(result.sent.map((entry) => entry.userId)).toEqual(["user-1", "user-1"]);
    expect(result.failures).toEqual([]);
  });

  it("sends nothing the day before or after her Period Prep date", async () => {
    for (const now of [new Date("2026-12-11T08:00:00Z"), new Date("2026-12-13T08:00:00Z")]) {
      const sent: string[] = [];
      await runPeriodPrepJob({
        now,
        users: [regularUser()],
        sendPush: (record) => { sent.push(record.endpoint); return Promise.resolve(); },
      });
      expect(sent).toEqual([]);
    }
  });

  it("sends nothing for an Irregular Cycle, even with Period Prep on", async () => {
    const sent: string[] = [];
    // 2026-12-12 would be the prep date if her cycles were regular.
    await runPeriodPrepJob({
      now: prepDayMorning,
      users: [irregularUser()],
      sendPush: (record) => { sent.push(record.endpoint); return Promise.resolve(); },
    });
    expect(sent).toEqual([]);
    expect(decidePeriodPrepRecipients({ now: prepDayMorning, users: [irregularUser()] })).toEqual([]);
  });

  it("sends nothing when Period Prep is turned off", async () => {
    const sent: string[] = [];
    await runPeriodPrepJob({
      now: prepDayMorning,
      users: [regularUser({ periodPrepOn: false })],
      sendPush: (record) => { sent.push(record.endpoint); return Promise.resolve(); },
    });
    expect(sent).toEqual([]);
  });

  it("sends nothing when she has no push subscription stored", async () => {
    const sent: string[] = [];
    await runPeriodPrepJob({
      now: prepDayMorning,
      users: [regularUser({ subscriptions: [] })],
      sendPush: (record) => { sent.push(record.endpoint); return Promise.resolve(); },
    });
    expect(sent).toEqual([]);
  });

  it("uses her stated last period start when she has no synced Logs yet", async () => {
    const sent: string[] = [];
    await runPeriodPrepJob({
      now: prepDayMorning,
      users: [regularUser({ flowDays: [], lastPeriodStart: "2026-11-20" })],
      sendPush: (record) => { sent.push(record.endpoint); return Promise.resolve(); },
    });
    expect(sent).toEqual(["https://push.example/one"]);
  });

  it("one failed push does not stop the others, and the failure is reported", async () => {
    const sent: string[] = [];
    const result = await runPeriodPrepJob({
      now: prepDayMorning,
      users: [
        regularUser({
          subscriptions: [subscription("https://push.example/gone"), subscription("https://push.example/one")],
        }),
      ],
      sendPush: (record) => {
        if (record.endpoint.endsWith("/gone")) return Promise.reject(new Error("410 Gone"));
        sent.push(record.endpoint);
        return Promise.resolve();
      },
    });

    expect(sent).toEqual(["https://push.example/one"]);
    expect(result.failures).toEqual([{ userId: "user-1", endpoint: "https://push.example/gone" }]);
  });

  it("the notification text never mentions periods, and opens Period Prep", () => {
    const text = `${PERIOD_PREP_NOTIFICATION.title} ${PERIOD_PREP_NOTIFICATION.body}`;

    expect(findIndiscreetWords(text)).toEqual([]);
    expect(PERIOD_PREP_NOTIFICATION.url).toBe("/period-prep");
  });
});
