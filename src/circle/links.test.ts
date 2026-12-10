import { describe, expect, it } from "vitest";
import { createRecordingDispatch } from "../dispatch/dispatch.ts";
import { messageLink } from "./links.ts";

describe("messageLink: how a message to a Circle Member leaves her phone (ADR-0008)", () => {
  it("opens WhatsApp to her number with the message filled in", () => {
    expect(messageLink({ phone: "+2348031234567", channel: "whatsapp" }, "Please call me when you can.")).toBe(
      "https://wa.me/2348031234567?text=Please%20call%20me%20when%20you%20can.",
    );
  });

  it("opens the SMS app to her number with the message filled in", () => {
    expect(messageLink({ phone: "+2347031234567", channel: "sms" }, "Hi Ada, I'm fine & safe?")).toBe(
      "sms:+2347031234567?body=Hi%20Ada%2C%20I'm%20fine%20%26%20safe%3F",
    );
  });

  it("keeps line breaks", () => {
    expect(messageLink({ phone: "+2348031234567", channel: "sms" }, "One\nTwo")).toBe("sms:+2348031234567?body=One%0ATwo");
  });

  it.each(["whatsapp", "sms"] as const)("builds a %s link Dispatch accepts", (channel) => {
    const { dispatch, opened } = createRecordingDispatch();
    const link = messageLink({ phone: "+2349012345678", channel }, "Check on me?");

    dispatch.open(link);

    expect(opened).toEqual([link]);
  });
});
