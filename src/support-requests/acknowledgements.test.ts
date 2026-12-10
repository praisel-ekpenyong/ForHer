import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../store/db.ts";
import {
  acknowledgementForRequest,
  loadAcknowledgements,
  supportRequestStatus,
  type AcknowledgementRecord,
} from "./acknowledgements.ts";

const adasOnIt: AcknowledgementRecord = {
  id: "ack-1",
  requestId: "req-1",
  memberId: "ada",
  memberName: "Ada",
  acknowledgedAt: "2026-12-10T09:05:00.000Z",
};
const anonymousOnIt: AcknowledgementRecord = {
  id: "ack-2",
  requestId: "req-2",
  memberId: null,
  memberName: null,
  acknowledgedAt: "2026-12-10T09:06:00.000Z",
};
const laterOnIt: AcknowledgementRecord = {
  id: "ack-3",
  requestId: "req-1",
  memberId: "bisi",
  memberName: "Bisi",
  acknowledgedAt: "2026-12-10T09:10:00.000Z",
};

describe("Support Request status (issue #12)", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("a request nobody acknowledged is Sent", () => {
    expect(supportRequestStatus([], "req-1")).toEqual({ state: "sent" });
    expect(supportRequestStatus([anonymousOnIt], "req-1")).toEqual({ state: "sent" });
  });

  it("an acknowledged request is On it, and by whom when the Circle Member is known", () => {
    expect(supportRequestStatus([adasOnIt], "req-1")).toEqual({
      state: "on-it",
      memberName: "Ada",
      acknowledgedAt: "2026-12-10T09:05:00.000Z",
    });
    expect(supportRequestStatus([anonymousOnIt], "req-2")).toEqual({
      state: "on-it",
      memberName: null,
      acknowledgedAt: "2026-12-10T09:06:00.000Z",
    });
  });

  it("the first Acknowledgement is the one she sees, when several somehow arrive", () => {
    expect(acknowledgementForRequest([laterOnIt, adasOnIt], "req-1")).toEqual(adasOnIt);
    expect(supportRequestStatus([laterOnIt, adasOnIt], "req-1")).toMatchObject({ memberName: "Ada" });
  });

  it("acknowledgements load from this phone, newest first", async () => {
    await db.acknowledgements.bulkPut([adasOnIt, anonymousOnIt, laterOnIt]);
    expect(await loadAcknowledgements()).toEqual([laterOnIt, anonymousOnIt, adasOnIt]);
  });
});
