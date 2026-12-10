import { describe, expect, it } from "vitest";
import type { Log } from "../logs/logs.ts";
import { addDays, buildDoctorReport } from "./reportData.ts";

/**
 * The Doctor Report's data (issue #17): cycles, period days, pain and
 * symptoms for a date range she picks, from the Logs on this phone. The
 * builder is the seam: it decides what is in the range and what her ids
 * mean in words a doctor can read.
 */

const CUSTOM_ID = "11111111-2222-3333-4444-555555555555";

function log(partial: Partial<Log> & Pick<Log, "date">): Log {
  return {
    id: `log-${partial.date}`,
    flow: null,
    painScore: null,
    painLocations: [],
    symptomIds: [],
    mood: null,
    painReliefTaken: null,
    notes: null,
    updatedAt: "2026-12-01T09:00:00.000Z",
    ...partial,
  };
}

const LOGS: Log[] = [
  log({
    date: "2026-11-26",
    flow: "medium",
    painScore: 7,
    painLocations: ["lower-abdomen"],
    symptomIds: ["headache", CUSTOM_ID],
    mood: "low",
    painReliefTaken: true,
    notes: "Rested at home.",
  }),
  log({ date: "2026-11-27", flow: "light", symptomIds: ["mystery-symptom"] }),
  log({ date: "2026-12-05", painScore: 3, symptomIds: ["nausea"], painReliefTaken: false }),
  log({ date: "2026-08-01", flow: "heavy", painScore: 9, notes: "OUT OF RANGE MARKER" }),
];

function report() {
  return buildDoctorReport({
    range: { from: "2026-11-01", to: "2026-12-10" },
    logs: LOGS,
    customSymptoms: [{ id: CUSTOM_ID, name: "Zobo days", updatedAt: "2026-11-01T09:00:00.000Z" }],
    cycles: [
      { start: "2026-10-01", lengthDays: 28 },
      { start: "2026-10-29", lengthDays: 28 },
      { start: "2026-11-26", lengthDays: 28 },
    ],
    displayName: "Adaeze",
    typicalCycleLength: 28,
  });
}

describe("buildDoctorReport", () => {
  it("holds only the days inside the range she picked, in date order", () => {
    const built = report();
    expect(built.from).toBe("2026-11-01");
    expect(built.to).toBe("2026-12-10");
    expect(built.days.map((day) => day.date)).toEqual(["2026-11-26", "2026-11-27", "2026-12-05"]);
    expect(JSON.stringify(built)).not.toContain("OUT OF RANGE MARKER");
    // Her free-text notes never enter the Doctor Report data (#61, #17 scope).
    expect(JSON.stringify(built)).not.toContain("Rested at home.");
  });

  it("names her period days: the in-range days she logged flow for", () => {
    expect(report().periodDays).toEqual(["2026-11-26", "2026-11-27"]);
  });

  it("holds only the cycles that start inside the range", () => {
    expect(report().cycles).toEqual([{ start: "2026-11-26", lengthDays: 28 }]);
  });

  it("says what her ids mean: flow, pain, places and symptoms — no mood, relief or notes", () => {
    const [first] = report().days;
    expect(first).toEqual({
      date: "2026-11-26",
      flow: "Medium",
      painScore: 7,
      painLocations: ["Lower belly"],
      symptoms: ["Headache", "Zobo days"],
    });
  });

  it("keeps a symptom id she no longer has a name for, rather than dropping it", () => {
    const second = report().days[1];
    expect(second?.symptoms).toEqual(["mystery-symptom"]);
    expect(second?.painScore).toBeNull();
  });

  it("carries her name and the cycle length she told ForHer, for the report's heading", () => {
    const built = report();
    expect(built.displayName).toBe("Adaeze");
    expect(built.typicalCycleLength).toBe(28);
  });

  it("is empty but valid for a range with nothing logged", () => {
    const built = buildDoctorReport({
      range: { from: "2027-01-01", to: "2027-01-31" },
      logs: LOGS,
      customSymptoms: [],
      cycles: [],
      displayName: null,
      typicalCycleLength: null,
    });
    expect(built.days).toEqual([]);
    expect(built.periodDays).toEqual([]);
    expect(built.cycles).toEqual([]);
  });

  it.each([
    ["2026-12-10", "2026-11-01"],
    ["2026-02-30", "2026-12-10"],
    ["2026-11-01", "not-a-date"],
  ])("refuses a range she cannot mean: %s to %s", (from, to) => {
    expect(() =>
      buildDoctorReport({
        range: { from, to },
        logs: [],
        customSymptoms: [],
        cycles: [],
        displayName: null,
        typicalCycleLength: null,
      }),
    ).toThrow();
  });
});

describe("addDays", () => {
  it.each([
    ["2026-01-31", 1, "2026-02-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2026-03-01", -1, "2026-02-28"],
    ["2026-12-10", -89, "2026-09-12"],
    ["2026-12-10", 0, "2026-12-10"],
  ])("%s %+d days is %s", (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });

  it("refuses a day that is not a real calendar date", () => {
    expect(() => addDays("2026-02-30", 1)).toThrow();
  });
});
