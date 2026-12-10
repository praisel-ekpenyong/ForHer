import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../store/db.ts";
import { loadLogForDate, loadLogs, removeFlowForDate, setFlowForDate } from "./logs.ts";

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

  it("a change logged while her phone's clock runs behind keeps the later edit time", async () => {
    await setFlowForDate("2026-12-09", "light", at("11:00"), today);
    await setFlowForDate("2026-12-09", "heavy", at("08:00"), today);

    expect(await loadLogForDate("2026-12-09")).toMatchObject({
      flow: "heavy",
      updatedAt: "2026-12-10T11:00:00.001Z",
    });
  });
});
