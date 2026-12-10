import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../store/db.ts";
import {
  loadLogForDate,
  loadLogs,
  removeFlowForDate,
  removeLogForDate,
  saveLogForDate,
  setFlowForDate,
  updateLogForDate,
  type LogDetails,
} from "./logs.ts";

const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);
const today = "2026-12-10";

describe("period day Logs on this phone", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("logs the flow for a day, and lists her period days in order", async () => {
    await setFlowForDate("2026-12-09", "heavy", at("09:00"), today);
    await setFlowForDate("2026-12-08", "light", at("09:01"), today);
    await setFlowForDate("2026-12-10", "medium", at("09:02"), today);

    expect(await loadLogs()).toMatchObject([
      { date: "2026-12-08", flow: "light" },
      { date: "2026-12-09", flow: "heavy" },
      { date: "2026-12-10", flow: "medium" },
    ]);
    expect(await loadLogForDate("2026-12-09")).toMatchObject({ date: "2026-12-09", flow: "heavy" });
  });

  it("changing a day's flow changes that day's Log, not a new one", async () => {
    await setFlowForDate("2026-12-09", "light", at("09:00"), today);
    const before = await loadLogForDate("2026-12-09");

    await setFlowForDate("2026-12-09", "very-heavy", at("09:05"), today);

    const after = await loadLogForDate("2026-12-09");
    expect(after).toMatchObject({ id: before?.id, date: "2026-12-09", flow: "very-heavy" });
    expect(await loadLogs()).toHaveLength(1);
  });

  it("removing a day's flow removes that day, and logging it again works", async () => {
    await setFlowForDate("2026-12-09", "medium", at("09:00"), today);
    await removeFlowForDate("2026-12-09", at("09:05"));

    expect(await loadLogForDate("2026-12-09")).toBeUndefined();
    expect(await loadLogs()).toEqual([]);

    await setFlowForDate("2026-12-09", "light", at("09:10"), today);
    expect(await loadLogForDate("2026-12-09")).toMatchObject({ date: "2026-12-09", flow: "light" });
  });

  it("refuses to log flow for a day that has not happened, or a date that is not real", async () => {
    await expect(setFlowForDate("2026-12-11", "light", at("09:00"), today)).rejects.toThrow();
    await expect(setFlowForDate("2026-02-30", "light", at("09:00"), today)).rejects.toThrow();
    expect(await loadLogs()).toEqual([]);
  });

  it("logs every field for today, then edits and deletes that Log", async () => {
    await saveLogForDate(
      "2026-12-10",
      {
        flow: "medium",
        painScore: 7,
        painLocations: ["lower-abdomen", "lower-back"],
        symptomIds: ["headache", "nausea"],
        mood: "low",
        painReliefTaken: true,
        notes: "Stayed home.",
      },
      at("09:00"),
      today,
    );

    expect(await loadLogForDate("2026-12-10")).toMatchObject({
      date: "2026-12-10",
      flow: "medium",
      painScore: 7,
      painLocations: ["lower-abdomen", "lower-back"],
      symptomIds: ["headache", "nausea"],
      mood: "low",
      painReliefTaken: true,
      notes: "Stayed home.",
    });

    await updateLogForDate("2026-12-10", { painScore: 3, painReliefTaken: false, mood: "okay" }, at("09:05"), today);
    expect(await loadLogForDate("2026-12-10")).toMatchObject({
      flow: "medium",
      painScore: 3,
      painLocations: ["lower-abdomen", "lower-back"],
      symptomIds: ["headache", "nausea"],
      mood: "okay",
      painReliefTaken: false,
    });

    await removeLogForDate("2026-12-10", at("09:10"));
    expect(await loadLogForDate("2026-12-10")).toBeUndefined();
    expect(await loadLogs()).toEqual([]);
  });

  it("logs a past day with no flow, and clearing flow keeps her pain", async () => {
    await saveLogForDate(
      "2026-12-01",
      {
        flow: null,
        painScore: 5,
        painLocations: ["head"],
        symptomIds: ["tiredness"],
        mood: null,
        painReliefTaken: null,
        notes: null,
      },
      at("09:00"),
      today,
    );
    expect(await loadLogForDate("2026-12-01")).toMatchObject({ flow: null, painScore: 5 });

    await setFlowForDate("2026-12-01", "light", at("09:05"), today);
    await removeFlowForDate("2026-12-01", at("09:10"));
    expect(await loadLogForDate("2026-12-01")).toMatchObject({ flow: null, painScore: 5, symptomIds: ["tiredness"] });
  });

  it("refuses pain, mood, symptom and notes values ForHer cannot store", async () => {
    const base: LogDetails = {
      flow: "light",
      painScore: null,
      painLocations: [],
      symptomIds: [] as string[],
      mood: null,
      painReliefTaken: null,
      notes: null,
    };
    await expect(saveLogForDate("2026-12-09", { ...base, painScore: 11 }, at("09:00"), today)).rejects.toThrow();
    await expect(saveLogForDate("2026-12-09", { ...base, painScore: -1 }, at("09:00"), today)).rejects.toThrow();
    await expect(saveLogForDate("2026-12-09", { ...base, painScore: 2.5 }, at("09:00"), today)).rejects.toThrow();
    await expect(
      saveLogForDate("2026-12-09", { ...base, painLocations: ["elbow" as never] }, at("09:00"), today),
    ).rejects.toThrow();
    await expect(
      saveLogForDate("2026-12-09", { ...base, symptomIds: ["Not A Symptom!"] }, at("09:00"), today),
    ).rejects.toThrow();
    await expect(
      saveLogForDate("2026-12-09", { ...base, mood: "furious" as never }, at("09:00"), today),
    ).rejects.toThrow();
    await expect(
      saveLogForDate("2026-12-09", { ...base, notes: "x".repeat(1001) }, at("09:00"), today),
    ).rejects.toThrow();
    await expect(saveLogForDate("2026-12-11", base, at("09:00"), today)).rejects.toThrow();
    expect(await loadLogs()).toEqual([]);
  });

  it("pain relief is yes or no only: never a drug name or a dose (ADR-0002)", async () => {
    const base: LogDetails = {
      flow: "light",
      painScore: 4,
      painLocations: [],
      symptomIds: [] as string[],
      mood: null,
      painReliefTaken: null,
      notes: null,
    };
    await expect(
      saveLogForDate("2026-12-09", { ...base, painReliefTaken: "ibuprofen 400mg" as never }, at("09:00"), today),
    ).rejects.toThrow();

    await saveLogForDate("2026-12-09", { ...base, painReliefTaken: true }, at("09:00"), today);
    const log = await loadLogForDate("2026-12-09");
    expect(Object.keys(log ?? {}).sort()).toEqual(
      [
        "date",
        "flow",
        "id",
        "mood",
        "notes",
        "painLocations",
        "painReliefTaken",
        "painScore",
        "symptomIds",
        "updatedAt",
      ].sort(),
    );
  });

  it("a Log written before the full daily Log existed gains the new fields when she edits it", async () => {
    // As stored by issue #5's version of ForHer: flow and nothing else.
    await db.logs.put({
      id: "legacy-log",
      date: "2026-12-09",
      flow: "heavy",
      updatedAt: at("09:00").toISOString(),
    } as never);

    await updateLogForDate("2026-12-09", { painScore: 6, notes: "Felt drained." }, at("09:05"), today);

    expect(await loadLogForDate("2026-12-09")).toMatchObject({
      id: "legacy-log",
      flow: "heavy",
      painScore: 6,
      painLocations: [],
      symptomIds: [],
      mood: null,
      painReliefTaken: null,
      notes: "Felt drained.",
    });
  });

  it("a change logged while her phone's clock runs behind keeps the later edit time", async () => {
    await setFlowForDate("2026-12-09", "light", at("11:00"), today);
    await setFlowForDate("2026-12-09", "heavy", at("08:00"), today);

    expect(await loadLogForDate("2026-12-09")).toMatchObject({
      flow: "heavy",
      updatedAt: "2026-12-10T11:00:00.001Z",
    });
  });
});
