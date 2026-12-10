import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Profile } from "../account/account.ts";
import type { CircleMember } from "../circle/circleMembers.ts";
import { db } from "../store/db.ts";
import type { AcknowledgementRecord } from "../support-requests/acknowledgements.ts";
import type { SupportRequestRecord } from "../support-requests/supportRequests.ts";
import { buildRawExport, loadRawExport } from "./exportData.ts";

/**
 * Her raw data export (issue #17, NDPA portability): everything ForHer
 * holds about her, from this phone, and nothing of anyone else's. The
 * builder decides the inclusion list; the loader proves it against the
 * on-phone database she actually has.
 */

const PROFILE: Profile = {
  displayName: "Adaeze",
  cycleInfo: { lastPeriodStart: "2026-11-26", typicalCycleLength: 28 },
  periodPrepOn: true,
};

const CIRCLE_MEMBER: CircleMember = {
  id: "member-1",
  name: "Chidi",
  phone: "+2348031234567",
  channel: "whatsapp",
  wording: {},
  headsUp: true,
  updatedAt: "2026-12-01T09:00:00.000Z",
};

const SUPPORT_REQUEST: SupportRequestRecord = {
  id: "request-1",
  kind: "call-me",
  recipientMemberIds: ["member-1"],
  locationAttached: false,
  createdOffline: false,
  tokenHash: "deadbeefcafe-token-hash",
  expiresAt: "2026-12-11T09:00:00.000Z",
  createdAt: "2026-12-10T09:00:00.000Z",
};

const ACKNOWLEDGEMENT: AcknowledgementRecord = {
  id: "ack-1",
  requestId: "request-1",
  memberId: "member-1",
  memberName: "Chidi",
  acknowledgedAt: "2026-12-10T09:05:00.000Z",
};

describe("buildRawExport", () => {
  it("contains all of her data, section by section", () => {
    const exported = buildRawExport({
      exportedAt: "2026-12-10T10:00:00.000Z",
      profile: PROFILE,
      logs: [
        {
          id: "log-1",
          date: "2026-11-26",
          flow: "medium",
          painScore: 7,
          painLocations: ["lower-abdomen"],
          symptomIds: ["headache"],
          mood: "low",
          painReliefTaken: true,
          notes: "Rested at home.",
          updatedAt: "2026-11-26T10:00:00.000Z",
        },
      ],
      customSymptoms: [{ id: "symptom-1", name: "Zobo days", updatedAt: "2026-11-01T09:00:00.000Z" }],
      likedMeals: ["pepper-soup"],
      essentials: ["pads"],
      comfortPreferences: {
        helpfulTechniques: ["hot-water-bottle"],
        savedClinic: { name: "Abuja Clinic", phone: "08030000000" },
        supportRequestKinds: ["call-me"],
      },
      lastKnownPosition: { latitude: 9.0765, longitude: 7.3986 },
      circleMembers: [CIRCLE_MEMBER],
      supportRequests: [SUPPORT_REQUEST],
      acknowledgements: [ACKNOWLEDGEMENT],
    });

    expect(exported.exportedAt).toBe("2026-12-10T10:00:00.000Z");
    expect(exported.profile).toEqual({
      displayName: "Adaeze",
      cycleInfo: { lastPeriodStart: "2026-11-26", typicalCycleLength: 28 },
      periodPrepOn: true,
    });
    expect(exported.logs).toEqual([
      expect.objectContaining({ date: "2026-11-26", flow: "medium", painScore: 7, notes: "Rested at home." }),
    ]);
    expect(exported.customSymptoms).toEqual([
      { id: "symptom-1", name: "Zobo days", updatedAt: "2026-11-01T09:00:00.000Z" },
    ]);
    expect(exported.preferences).toEqual({
      likedMeals: ["pepper-soup"],
      essentials: ["pads"],
      comfort: {
        helpfulTechniques: ["hot-water-bottle"],
        savedClinic: { name: "Abuja Clinic", phone: "08030000000" },
        supportRequestKinds: ["call-me"],
      },
      lastKnownPosition: { latitude: 9.0765, longitude: 7.3986 },
    });
    expect(exported.circleMembers).toEqual([CIRCLE_MEMBER]);
    expect(exported.supportRequests).toEqual([
      {
        id: "request-1",
        kind: "call-me",
        recipientMemberIds: ["member-1"],
        locationAttached: false,
        createdOffline: false,
        expiresAt: "2026-12-11T09:00:00.000Z",
        createdAt: "2026-12-10T09:00:00.000Z",
      },
    ]);
    expect(exported.acknowledgements).toEqual([ACKNOWLEDGEMENT]);
  });

  it("never carries a token hash or any other secret-shaped field", () => {
    const exported = buildRawExport({
      exportedAt: "2026-12-10T10:00:00.000Z",
      profile: PROFILE,
      logs: [],
      customSymptoms: [],
      likedMeals: [],
      essentials: [],
      comfortPreferences: { helpfulTechniques: [], savedClinic: null, supportRequestKinds: ["call-me"] },
      lastKnownPosition: null,
      circleMembers: [],
      supportRequests: [SUPPORT_REQUEST],
      acknowledgements: [],
    });
    const asJson = JSON.stringify(exported);
    expect(asJson).not.toContain("deadbeefcafe-token-hash");
    expect(asJson).not.toContain("tokenHash");
    expect(asJson).not.toContain("pin");
  });

  it("sorts her records so the file reads the same every time", () => {
    const exported = buildRawExport({
      exportedAt: "2026-12-10T10:00:00.000Z",
      profile: null,
      logs: [
        {
          id: "log-2",
          date: "2026-12-01",
          flow: null,
          painScore: 2,
          painLocations: [],
          symptomIds: [],
          mood: null,
          painReliefTaken: null,
          notes: null,
          updatedAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: "log-1",
          date: "2026-11-26",
          flow: "light",
          painScore: null,
          painLocations: [],
          symptomIds: [],
          mood: null,
          painReliefTaken: null,
          notes: null,
          updatedAt: "2026-11-26T10:00:00.000Z",
        },
      ],
      customSymptoms: [],
      likedMeals: [],
      essentials: [],
      comfortPreferences: { helpfulTechniques: [], savedClinic: null, supportRequestKinds: ["call-me"] },
      lastKnownPosition: null,
      circleMembers: [],
      supportRequests: [],
      acknowledgements: [],
    });
    expect(exported.profile).toBeNull();
    expect(exported.logs.map((log) => log.date)).toEqual(["2026-11-26", "2026-12-01"]);
  });
});

describe("loadRawExport", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("reads everything she has on this phone, normalised, with no hashes", async () => {
    await db.logs.put({
      id: "log-1",
      date: "2026-11-26",
      flow: "medium",
      painScore: 7,
      painLocations: [],
      symptomIds: ["headache"],
      mood: null,
      painReliefTaken: null,
      notes: null,
      updatedAt: "2026-11-26T10:00:00.000Z",
    });
    // A Log from before the full daily Log existed: only flow was stored.
    // @ts-expect-error old shape stored by an earlier version
    await db.logs.put({
      id: "old-log",
      date: "2026-10-29",
      flow: "light",
    });
    await db.customSymptoms.put({ id: "symptom-1", name: "Zobo days", updatedAt: "2026-11-01T09:00:00.000Z" });
    await db.preferences.bulkPut([
      { key: "liked-meals", value: { ids: ["pepper-soup"] }, updatedAt: "2026-12-01T09:00:00.000Z" },
      { key: "essentials", value: { ids: ["pads"] }, updatedAt: "2026-12-01T09:00:00.000Z" },
      {
        key: "comfort",
        value: {
          helpfulTechniques: ["breathing"],
          savedClinic: null,
          supportRequestKinds: ["call-me", "check-on-me"],
        },
      },
      { key: "comfort-last-position", value: { latitude: 9.0765, longitude: 7.3986 } },
    ]);
    await db.circleMembers.put(CIRCLE_MEMBER);
    await db.supportRequests.put(SUPPORT_REQUEST);
    await db.acknowledgements.put(ACKNOWLEDGEMENT);

    const exported = await loadRawExport(PROFILE, "2026-12-10T10:00:00.000Z");
    const asJson = JSON.stringify(exported);

    expect(exported.logs).toContainEqual(
      expect.objectContaining({ id: "old-log", date: "2026-10-29", flow: "light", painScore: null, symptomIds: [] }),
    );
    expect(exported.logs).toContainEqual(expect.objectContaining({ id: "log-1", painScore: 7 }));
    expect(exported.customSymptoms).toEqual([
      { id: "symptom-1", name: "Zobo days", updatedAt: "2026-11-01T09:00:00.000Z" },
    ]);
    expect(exported.preferences.likedMeals).toEqual(["pepper-soup"]);
    expect(exported.preferences.essentials).toEqual(["pads"]);
    expect(exported.preferences.comfort.savedClinic).toBeNull();
    expect(exported.preferences.comfort.supportRequestKinds).toEqual(["call-me", "check-on-me"]);
    expect(exported.preferences.lastKnownPosition).toEqual({ latitude: 9.0765, longitude: 7.3986 });
    expect(exported.circleMembers).toEqual([CIRCLE_MEMBER]);
    expect(exported.supportRequests).toHaveLength(1);
    expect(exported.acknowledgements).toEqual([ACKNOWLEDGEMENT]);
    expect(asJson).not.toContain("deadbeefcafe-token-hash");
    expect(asJson).not.toContain("syncState");
  });
});
