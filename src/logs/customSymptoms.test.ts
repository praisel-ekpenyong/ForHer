import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../store/db.ts";
import {
  createCustomSymptom,
  loadCustomSymptoms,
  removeCustomSymptom,
  renameCustomSymptom,
} from "./customSymptoms.ts";

const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);

describe("her custom symptoms on this phone", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("creates, renames and deletes a custom symptom", async () => {
    const id = await createCustomSymptom("  Hot water bottle  ", at("09:00"));
    expect(await loadCustomSymptoms()).toEqual([
      { id, name: "Hot water bottle", updatedAt: at("09:00").toISOString() },
    ]);

    await renameCustomSymptom(id, "Hot-water-bottle days", at("09:05"));
    expect(await loadCustomSymptoms()).toMatchObject([{ id, name: "Hot-water-bottle days" }]);

    await removeCustomSymptom(id, at("09:10"));
    expect(await loadCustomSymptoms()).toEqual([]);
  });

  it("lists her custom symptoms in name order", async () => {
    await createCustomSymptom("Zobo cravings", at("09:00"));
    await createCustomSymptom("Abuja heat", at("09:01"));

    expect((await loadCustomSymptoms()).map((symptom) => symptom.name)).toEqual([
      "Abuja heat",
      "Zobo cravings",
    ]);
  });

  it("refuses an empty or over-long custom symptom name", async () => {
    await expect(createCustomSymptom("   ", at("09:00"))).rejects.toThrow();
    await expect(createCustomSymptom("x".repeat(61), at("09:00"))).rejects.toThrow();
    expect(await loadCustomSymptoms()).toEqual([]);
  });
});
