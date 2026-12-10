import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { saveCircleMember, type CircleMemberDetails } from "../circle/circleMembers.ts";
import { db } from "../store/db.ts";
import { isPilotEventName, loadPendingEvents, recordEvent, supportRequestSentEventName } from "./events.ts";

const at = (time: string) => new Date(`2026-12-10T${time}:00.000Z`);

describe("Pilot events (issue #20)", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  it("queues a named event with only its name and timestamp, for sync to push later", async () => {
    expect(await recordEvent("comfort-mode-opened", at("09:00"))).toBe(true);

    const pending = await loadPendingEvents();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.eventName).toBe("comfort-mode-opened");
    expect(pending[0]?.occurredAt).toBe("2026-12-10T09:00:00.000Z");
    expect(pending[0]?.id).toBeTruthy();
    // The queued row carries no health detail of any kind.
    expect(Object.keys(pending[0] ?? {}).sort()).toEqual(["eventName", "id", "occurredAt"]);
  });

  it("a Support Request sent carries only its kind, inside the closed enum value itself", async () => {
    expect(supportRequestSentEventName("call-me")).toBe("support-request-sent:call-me");
    expect(supportRequestSentEventName("medical-help")).toBe("support-request-sent:medical-help");
    expect(isPilotEventName("support-request-sent:bring-food")).toBe(true);
    expect(isPilotEventName("support-request-sent:")).toBe(false);
    expect(isPilotEventName("support-request-sent:secret-kind")).toBe(false);
    expect(isPilotEventName("pain-logged")).toBe(false);

    expect(await recordEvent(supportRequestSentEventName("check-on-me"), at("09:05"))).toBe(true);
    expect((await loadPendingEvents()).map((event) => event.eventName)).toEqual(["support-request-sent:check-on-me"]);
  });

  it("adding a Circle Member queues circle-member-added; changing one does not", async () => {
    const mum: CircleMemberDetails = {
      name: "Mum",
      phone: "+2348031234567",
      channel: "sms",
      wording: {},
      headsUp: false,
    };

    const id = await saveCircleMember(null, mum, at("09:00"));
    await saveCircleMember(id, { ...mum, channel: "whatsapp" }, at("09:05"));

    expect((await loadPendingEvents()).map((event) => event.eventName)).toEqual(["circle-member-added"]);
  });

  it("refuses a name outside the closed enum instead of queueing free text", async () => {
    const forged = "flow: heavy" as never;
    expect(await recordEvent(forged, at("09:10"))).toBe(false);
    expect(await loadPendingEvents()).toEqual([]);
  });
});
