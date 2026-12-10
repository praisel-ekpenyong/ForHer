import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../store/db.ts";
import { SUPPORT_REQUEST_KINDS } from "../support-requests/composer.ts";
import { loadComfortPreferences, setSupportRequestKinds } from "./preferences.ts";

describe("Comfort Mode preferences: which Support Request kinds appear (issue #11)", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("shows every kind until she chooses fewer, including for preferences stored before this choice existed", async () => {
    await db.preferences.put({ key: "comfort", value: { helpfulTechniques: ["heat"], savedClinic: null } });

    expect((await loadComfortPreferences()).supportRequestKinds).toEqual([...SUPPORT_REQUEST_KINDS]);
  });

  it("keeps the kinds she chose, in the usual order", async () => {
    await setSupportRequestKinds(["bring-food", "call-me"]);

    expect((await loadComfortPreferences()).supportRequestKinds).toEqual(["call-me", "bring-food"]);
  });

  it("never leaves Comfort Mode with no Support Request to offer", async () => {
    await setSupportRequestKinds(["call-me"]);
    await setSupportRequestKinds([]);

    expect((await loadComfortPreferences()).supportRequestKinds).toEqual(["call-me"]);
  });
});
