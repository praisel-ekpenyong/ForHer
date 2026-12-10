import { describe, expect, it } from "vitest";
import { createRecordingDispatch } from "../dispatch/dispatch.ts";
import { findIndiscreetWords } from "../privacy/discreet.ts";
import {
  SUPPORT_REQUEST_KINDS,
  composeSupportRequestLinks,
  type SupportRequestRecipient,
} from "./composer.ts";

const ada: SupportRequestRecipient = { id: "ada", name: "Ada", phone: "+2347037654321", channel: "whatsapp", wording: {} };
const mum: SupportRequestRecipient = { id: "mum", name: "Mum", phone: "+2348031234567", channel: "sms", wording: {} };

const DEFAULT_TEXT: Record<(typeof SUPPORT_REQUEST_KINDS)[number], string> = {
  "call-me": "Please call me when you can.",
  "check-on-me": "I'm not feeling well. Could you check on me?",
  "bring-food": "I'm not feeling well. Could you bring me something to eat?",
  "bring-pads": "Could you pick up a few things from the shop for me?",
};

/** The message inside a link Dispatch opened, whichever app it opens. */
function textOf(link: string): string {
  const query = link.split("?")[1] ?? "";
  return decodeURIComponent(new URLSearchParams(query).get(link.startsWith("sms:") ? "body" : "text") ?? "");
}

describe("Support Request composer (ADR-0008; issue #11)", () => {
  it("covers the everyday kinds a User chooses for Comfort Mode", () => {
    expect(SUPPORT_REQUEST_KINDS).toEqual(["call-me", "check-on-me", "bring-food", "bring-pads"]);
  });

  it.each(SUPPORT_REQUEST_KINDS)("the %s kind opens WhatsApp to a WhatsApp Circle Member, discreetly worded", (kind) => {
    const [composed] = composeSupportRequestLinks({ kind, recipients: [ada], online: true });

    expect(composed?.link).toBe(`https://wa.me/2347037654321?text=${encodeURIComponent(DEFAULT_TEXT[kind])}`);
    expect(composed?.text).toBe(DEFAULT_TEXT[kind]);
    expect(findIndiscreetWords(composed?.text ?? "")).toEqual([]);
  });

  it.each(SUPPORT_REQUEST_KINDS)("the %s kind opens SMS to an SMS Circle Member, discreetly worded", (kind) => {
    const [composed] = composeSupportRequestLinks({ kind, recipients: [mum], online: true });

    expect(composed?.link).toBe(`sms:+2348031234567?body=${encodeURIComponent(DEFAULT_TEXT[kind])}`);
    expect(findIndiscreetWords(composed?.text ?? "")).toEqual([]);
  });

  it("uses her own wording for that Circle Member", () => {
    const [composed] = composeSupportRequestLinks({
      kind: "call-me",
      recipients: [{ ...mum, wording: { "call-me": "Mummy, abeg call me when you fit." } }],
      online: true,
    });

    expect(composed?.text).toBe("Mummy, abeg call me when you fit.");
    expect(composed?.link).toBe(`sms:+2348031234567?body=${encodeURIComponent("Mummy, abeg call me when you fit.")}`);
  });

  it("adds the map link only when her location is attached", () => {
    const here = { latitude: 9.0765, longitude: 7.3986 };
    const [withLocation] = composeSupportRequestLinks({ kind: "bring-food", recipients: [ada], online: true, location: here });
    const [withoutLocation] = composeSupportRequestLinks({ kind: "bring-food", recipients: [ada], online: true, location: null });

    expect(withLocation?.text).toContain("https://www.google.com/maps/search/?api=1&query=9.0765,7.3986");
    expect(withoutLocation?.text).not.toContain("google.com/maps");
  });

  it("when online with an On it link, the message carries that link", () => {
    const onIt = "https://forher.example/on-it/abc123";
    const [composed] = composeSupportRequestLinks({ kind: "check-on-me", recipients: [ada], online: true, onItLink: onIt });

    expect(composed?.text).toContain(onIt);
    expect(textOf(composed?.link ?? "")).toContain(onIt);
  });

  it("when offline, everything goes by SMS and the message carries no On it link", () => {
    const composed = composeSupportRequestLinks({
      kind: "call-me",
      recipients: [ada, mum],
      online: false,
      onItLink: "https://forher.example/on-it/abc123",
    });

    expect(composed.map((link) => link.link)).toEqual([
      `sms:+2347037654321?body=${encodeURIComponent(DEFAULT_TEXT["call-me"])}`,
      `sms:+2348031234567?body=${encodeURIComponent(DEFAULT_TEXT["call-me"])}`,
    ]);
    expect(composed.map((link) => link.text).join("\n")).not.toContain("/on-it/");
  });

  it("composes one link per recipient, in the order given", () => {
    const composed = composeSupportRequestLinks({ kind: "bring-pads", recipients: [mum, ada], online: true });

    expect(composed.map((link) => link.recipientId)).toEqual(["mum", "ada"]);
  });

  it("composes nothing when there is no one to send to", () => {
    expect(composeSupportRequestLinks({ kind: "call-me", recipients: [], online: true })).toEqual([]);
  });

  it("every composed link is one Dispatch accepts", () => {
    const { dispatch, opened } = createRecordingDispatch();
    const composed = composeSupportRequestLinks({
      kind: "bring-food",
      recipients: [ada, mum],
      online: true,
      location: { latitude: 9.0765, longitude: 7.3986 },
      onItLink: "https://forher.example/on-it/abc123",
    });

    for (const link of composed) dispatch.open(link.link);

    expect(opened).toEqual(composed.map((link) => link.link));
  });
});
