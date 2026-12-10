import { describe, expect, it } from "vitest";
import {
  DOCTOR_NOTE_MAX_DAYS,
  DOCTOR_NOTE_MIN_DAYS,
  FEWER_THAN_THREE_CYCLES_BAND_DAYS,
  IRREGULAR_RANGE_DAYS,
  MINIMUM_WINDOW_HALF_WIDTH_DAYS,
  MIN_CYCLES_FOR_AVERAGE,
  NEW_PERIOD_GAP_DAYS,
  PERIOD_PREP_LEAD_DAYS,
  RECENT_CYCLES,
  cycleRules,
  type CalendarDate,
  type CycleRulesInput,
} from "./rules.ts";

// Worked examples from issue #6, with literal expected dates (not recomputed
// the way the module computes them). "Today" is 10 December 2026 unless a case
// says otherwise. A period is three flow days (start, start+1, start+2) unless
// a case builds its flow days by hand to test gaps and spotting.

function addDays(date: CalendarDate, days: number): CalendarDate {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days)).toISOString().slice(0, 10);
}

/** Three flow days from each period start. */
function periods(...starts: CalendarDate[]): CalendarDate[] {
  return starts.flatMap((start) => [start, addDays(start, 1), addDays(start, 2)]);
}

const TODAY = "2026-12-10";

interface Expected {
  pastCycles: { start: CalendarDate; lengthDays: number }[];
  periodWindow: { start: CalendarDate; end: CalendarDate } | null;
  irregular: boolean;
  worthMentioningToDoctor: boolean;
  periodPrepDate: CalendarDate | null;
}

interface Case {
  name: string;
  flowDays: CalendarDate[];
  typicalCycleLength: number | null;
  lastPeriodStart?: CalendarDate | null;
  today?: CalendarDate;
  expected: Expected;
}

const noCycles: Expected = {
  pastCycles: [],
  periodWindow: null,
  irregular: false,
  worthMentioningToDoctor: false,
  periodPrepDate: null,
};

const CASES: Case[] = [
  {
    name: "first cycle: one logged period and a stated typical length gives stated length ± 4 days",
    flowDays: periods("2026-11-20"),
    typicalCycleLength: 28,
    expected: {
      ...noCycles,
      periodWindow: { start: "2026-12-14", end: "2026-12-22" },
      periodPrepDate: "2026-12-12",
    },
  },
  {
    name: "first cycle from her stated last period start alone, with no Logs yet",
    flowDays: [],
    typicalCycleLength: 28,
    lastPeriodStart: "2026-11-20",
    expected: {
      ...noCycles,
      periodWindow: { start: "2026-12-14", end: "2026-12-22" },
      periodPrepDate: "2026-12-12",
    },
  },
  {
    name: "fewer than 3 cycles: the stated length is used, not the one completed cycle",
    flowDays: periods("2026-10-23", "2026-11-20"),
    typicalCycleLength: 30,
    expected: {
      pastCycles: [{ start: "2026-10-23", lengthDays: 28 }],
      periodWindow: { start: "2026-12-16", end: "2026-12-24" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-14",
    },
  },
  {
    name: "fewer than 3 cycles and typical length is not sure: no window, honestly",
    flowDays: periods("2026-10-23", "2026-11-20"),
    typicalCycleLength: null,
    expected: {
      pastCycles: [{ start: "2026-10-23", lengthDays: 28 }],
      periodWindow: null,
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: null,
    },
  },
  {
    name: "first cycle and typical length is not sure: no window",
    flowDays: periods("2026-11-20"),
    typicalCycleLength: null,
    expected: noCycles,
  },
  {
    name: "no period at all and not sure: nothing to show",
    flowDays: [],
    typicalCycleLength: null,
    expected: noCycles,
  },
  {
    name: "an implausible typical length counts as not sure",
    flowDays: periods("2026-11-20"),
    typicalCycleLength: 0,
    expected: noCycles,
  },
  {
    name: "3 or more cycles: the average of the last 6, ± 4 days when they do not vary",
    flowDays: periods("2026-09-03", "2026-10-01", "2026-10-29", "2026-11-26"),
    typicalCycleLength: null,
    expected: {
      pastCycles: [
        { start: "2026-09-03", lengthDays: 28 },
        { start: "2026-10-01", lengthDays: 28 },
        { start: "2026-10-29", lengthDays: 28 },
      ],
      periodWindow: { start: "2026-12-20", end: "2026-12-28" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-18",
    },
  },
  {
    name: "3 or more cycles: the window widens with their variation (26, 28, 30 -> average 28 ± 6)",
    flowDays: periods("2026-09-05", "2026-10-01", "2026-10-29", "2026-11-28"),
    typicalCycleLength: null,
    expected: {
      pastCycles: [
        { start: "2026-09-05", lengthDays: 26 },
        { start: "2026-10-01", lengthDays: 28 },
        { start: "2026-10-29", lengthDays: 30 },
      ],
      periodWindow: { start: "2026-12-20", end: "2027-01-01" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-18",
    },
  },
  {
    name: "exactly 9 days between shortest and longest recent cycle is not yet irregular (24, 33, 29 -> average 29 ± 9)",
    flowDays: periods("2026-09-04", "2026-09-28", "2026-10-31", "2026-11-29"),
    typicalCycleLength: null,
    expected: {
      pastCycles: [
        { start: "2026-09-04", lengthDays: 24 },
        { start: "2026-09-28", lengthDays: 33 },
        { start: "2026-10-31", lengthDays: 29 },
      ],
      periodWindow: { start: "2026-12-19", end: "2027-01-06" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-17",
    },
  },
  {
    name: "above the 9-day threshold (24, 34, 28) is an Irregular Cycle and stops the window",
    flowDays: periods("2026-09-01", "2026-09-25", "2026-10-29", "2026-11-26"),
    typicalCycleLength: 28,
    expected: {
      pastCycles: [
        { start: "2026-09-01", lengthDays: 24 },
        { start: "2026-09-25", lengthDays: 34 },
        { start: "2026-10-29", lengthDays: 28 },
      ],
      periodWindow: null,
      irregular: true,
      worthMentioningToDoctor: false,
      periodPrepDate: null,
    },
  },
  {
    name: "irregular is detected even with fewer than 3 cycles, and stops a stated-length window",
    flowDays: periods("2026-09-20", "2026-10-15", "2026-11-19"),
    typicalCycleLength: 28,
    expected: {
      pastCycles: [
        { start: "2026-09-20", lengthDays: 25 },
        { start: "2026-10-15", lengthDays: 35 },
      ],
      periodWindow: null,
      irregular: true,
      worthMentioningToDoctor: false,
      periodPrepDate: null,
    },
  },
  {
    name: "a recent cycle shorter than 24 days earns the doctor note, and the window still shows (23, 28, 28 -> average 26 ± 7)",
    flowDays: periods("2026-09-08", "2026-10-01", "2026-10-29", "2026-11-26"),
    typicalCycleLength: null,
    expected: {
      pastCycles: [
        { start: "2026-09-08", lengthDays: 23 },
        { start: "2026-10-01", lengthDays: 28 },
        { start: "2026-10-29", lengthDays: 28 },
      ],
      periodWindow: { start: "2026-12-15", end: "2026-12-29" },
      irregular: false,
      worthMentioningToDoctor: true,
      periodPrepDate: "2026-12-13",
    },
  },
  {
    name: "a recent cycle longer than 38 days earns the doctor note (39, 35, 33 -> average 36 ± 7)",
    flowDays: periods("2026-08-11", "2026-09-19", "2026-10-24", "2026-11-26"),
    typicalCycleLength: null,
    expected: {
      pastCycles: [
        { start: "2026-08-11", lengthDays: 39 },
        { start: "2026-09-19", lengthDays: 35 },
        { start: "2026-10-24", lengthDays: 33 },
      ],
      periodWindow: { start: "2026-12-25", end: "2027-01-08" },
      irregular: false,
      worthMentioningToDoctor: true,
      periodPrepDate: "2026-12-23",
    },
  },
  {
    name: "cycles of exactly 24 and exactly 38 days do not earn the doctor note (38, 34, 31 -> average 34 ± 8)",
    flowDays: periods("2026-08-15", "2026-09-22", "2026-10-26", "2026-11-26"),
    typicalCycleLength: null,
    expected: {
      pastCycles: [
        { start: "2026-08-15", lengthDays: 38 },
        { start: "2026-09-22", lengthDays: 34 },
        { start: "2026-10-26", lengthDays: 31 },
      ],
      periodWindow: { start: "2026-12-22", end: "2027-01-07" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-20",
    },
  },
  {
    name: "one very long cycle (28, 28, 70) is irregular, earns the doctor note, and stops confident prediction",
    flowDays: periods("2026-07-23", "2026-08-20", "2026-09-17", "2026-11-26"),
    typicalCycleLength: 28,
    expected: {
      pastCycles: [
        { start: "2026-07-23", lengthDays: 28 },
        { start: "2026-08-20", lengthDays: 28 },
        { start: "2026-09-17", lengthDays: 70 },
      ],
      periodWindow: null,
      irregular: true,
      worthMentioningToDoctor: true,
      periodPrepDate: null,
    },
  },
  {
    name: "only the last 6 cycles drive the average, the irregular check and the doctor note",
    // The first period is a single flow day, so the 11-day cycle before the
    // six recent 28-day cycles is a real start under the 10-flow-free-days rule.
    flowDays: [
      "2026-05-31",
      ...periods("2026-06-11", "2026-07-09", "2026-08-06", "2026-09-03", "2026-10-01", "2026-10-29", "2026-11-26"),
    ],
    typicalCycleLength: null,
    expected: {
      pastCycles: [
        { start: "2026-05-31", lengthDays: 11 },
        { start: "2026-06-11", lengthDays: 28 },
        { start: "2026-07-09", lengthDays: 28 },
        { start: "2026-08-06", lengthDays: 28 },
        { start: "2026-09-03", lengthDays: 28 },
        { start: "2026-10-01", lengthDays: 28 },
        { start: "2026-10-29", lengthDays: 28 },
      ],
      // All six recent cycles are 28 days, so the wild first cycle changes nothing.
      periodWindow: { start: "2026-12-20", end: "2026-12-28" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-18",
    },
  },
  {
    name: "a gap in Logs inside a period does not split the period",
    // 24 October and 21 November were never logged, inside two 28-day cycles.
    flowDays: ["2026-10-23", "2026-10-25", "2026-11-20", "2026-11-22"],
    typicalCycleLength: 28,
    lastPeriodStart: null,
    expected: {
      pastCycles: [{ start: "2026-10-23", lengthDays: 28 }],
      periodWindow: { start: "2026-12-14", end: "2026-12-22" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-12",
    },
  },
  {
    name: "spotting a few days after a period does not start a new period",
    flowDays: [...periods("2026-10-23"), "2026-10-30", ...periods("2026-11-20")],
    typicalCycleLength: 28,
    expected: {
      pastCycles: [{ start: "2026-10-23", lengthDays: 28 }],
      periodWindow: { start: "2026-12-14", end: "2026-12-22" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-12",
    },
  },
  {
    name: "flow 10 days after the last flow day (9 days with no flow) is still the same period",
    flowDays: ["2026-10-23", "2026-11-02"],
    typicalCycleLength: null,
    expected: noCycles,
  },
  {
    name: "flow 11 days after the last flow day (10 days with no flow) starts a new period",
    flowDays: ["2026-10-23", "2026-11-03"],
    typicalCycleLength: null,
    expected: {
      pastCycles: [{ start: "2026-10-23", lengthDays: 11 }],
      periodWindow: null,
      irregular: false,
      // 11 days is shorter than 24, so the gentle doctor note fires.
      worthMentioningToDoctor: true,
      periodPrepDate: null,
    },
  },
  {
    name: "a stated last period start that matches a logged start is not counted twice",
    flowDays: periods("2026-10-23", "2026-11-20"),
    typicalCycleLength: 28,
    lastPeriodStart: "2026-11-20",
    expected: {
      pastCycles: [{ start: "2026-10-23", lengthDays: 28 }],
      periodWindow: { start: "2026-12-14", end: "2026-12-22" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-12",
    },
  },
  {
    name: "a stated last period start before her Logs adds the cycle before them",
    flowDays: periods("2026-10-23", "2026-11-20"),
    typicalCycleLength: 28,
    lastPeriodStart: "2026-09-25",
    expected: {
      pastCycles: [
        { start: "2026-09-25", lengthDays: 28 },
        { start: "2026-10-23", lengthDays: 28 },
      ],
      periodWindow: { start: "2026-12-14", end: "2026-12-22" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-12",
    },
  },
  {
    name: "a stated last period start in the middle of a logged period is ignored",
    flowDays: periods("2026-10-23", "2026-11-20"),
    typicalCycleLength: 28,
    lastPeriodStart: "2026-10-24",
    expected: {
      pastCycles: [{ start: "2026-10-23", lengthDays: 28 }],
      periodWindow: { start: "2026-12-14", end: "2026-12-22" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-12",
    },
  },
  {
    name: "unsorted, duplicated, future and impossible flow days are tidied before the rules run",
    flowDays: [
      "2026-11-21",
      "2026-10-24",
      "2026-12-20",
      "2026-10-23",
      "2026-11-20",
      "2026-10-23",
      "2026-02-30",
      "not-a-date",
      "2026-11-22",
      "2026-10-25",
    ],
    typicalCycleLength: 28,
    expected: {
      pastCycles: [{ start: "2026-10-23", lengthDays: 28 }],
      periodWindow: { start: "2026-12-14", end: "2026-12-22" },
      irregular: false,
      worthMentioningToDoctor: false,
      periodPrepDate: "2026-12-12",
    },
  },
  {
    name: "a stated last period start in the future does not anchor a window",
    flowDays: [],
    typicalCycleLength: 28,
    lastPeriodStart: "2026-12-20",
    expected: noCycles,
  },
  {
    name: "a window that is already past is still reported as it was; it is not moved to today",
    flowDays: periods("2026-09-01"),
    typicalCycleLength: 28,
    expected: {
      ...noCycles,
      periodWindow: { start: "2026-09-25", end: "2026-10-03" },
      periodPrepDate: "2026-09-23",
    },
  },
];

describe("cycle rules (issue #6)", () => {
  it.each(CASES)("$name", (testCase) => {
    const input: CycleRulesInput = {
      flowDays: testCase.flowDays,
      typicalCycleLength: testCase.typicalCycleLength,
      lastPeriodStart: testCase.lastPeriodStart ?? null,
      today: testCase.today ?? TODAY,
    };

    expect(cycleRules(input)).toEqual(testCase.expected);
  });

  it("names every threshold, with the values the clinician will confirm before the pilot", () => {
    expect(NEW_PERIOD_GAP_DAYS).toBe(10);
    expect(MIN_CYCLES_FOR_AVERAGE).toBe(3);
    expect(FEWER_THAN_THREE_CYCLES_BAND_DAYS).toBe(4);
    expect(MINIMUM_WINDOW_HALF_WIDTH_DAYS).toBe(4);
    expect(RECENT_CYCLES).toBe(6);
    expect(IRREGULAR_RANGE_DAYS).toBe(9);
    expect(DOCTOR_NOTE_MIN_DAYS).toBe(24);
    expect(DOCTOR_NOTE_MAX_DAYS).toBe(38);
    expect(PERIOD_PREP_LEAD_DAYS).toBe(2);
  });

  it("never predicts a fertile window or ovulation (ADR-0007)", () => {
    const output = cycleRules({
      flowDays: periods("2026-09-03", "2026-10-01", "2026-10-29", "2026-11-26"),
      typicalCycleLength: 28,
      lastPeriodStart: null,
      today: TODAY,
    });

    expect(Object.keys(output).sort()).toEqual([
      "irregular",
      "pastCycles",
      "periodPrepDate",
      "periodWindow",
      "worthMentioningToDoctor",
    ]);
    expect(Object.keys(output.periodWindow ?? {}).sort()).toEqual(["end", "start"]);
    expect(Object.keys(output.pastCycles[0] ?? {}).sort()).toEqual(["lengthDays", "start"]);
  });
});
