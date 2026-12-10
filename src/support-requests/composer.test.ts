import { describe, expect, it } from "vitest";
import { createRecordingDispatch } from "../dispatch/dispatch.ts";
import { en } from "../i18n/en.ts";
import { findIndiscreetWords } from "../privacy/discreet.ts";
import {
  MEDICAL_HELP_KIND,
  SUPPORT_REQUEST_KINDS,
  composeMedicalHelpRequest,
  composeSupportRequestLinks,
  isRecordedSupportRequestKind,
  isSupportRequestKind,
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

  it("the everyday kinds she chooses do not include medical help, which is recorded under its own kind", () => {
    expect(MEDICAL_HELP_KIND).toBe("medical-help");
    expect(isSupportRequestKind("medical-help")).toBe(false);
    expect(isRecordedSupportRequestKind("medical-help")).toBe(true);
    expect(isRecordedSupportRequestKind("call-me")).toBe(true);
    expect(isRecordedSupportRequestKind("circle-invite")).toBe(false);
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

describe("Medical Help Request composer (ADR-0008; issue #13)", () => {
  const here = { latitude: 9.0765, longitude: 7.3986 };

  it("composes one group SMS to every Circle Member, whatever their own channel, with the map link to her location", () => {
    const composed = composeMedicalHelpRequest({ recipients: [ada, mum], location: here });

    expect(composed?.recipientIds).toEqual(["ada", "mum"]);
    expect(composed?.text).toBe(
      "I need medical help. Please call me or come now.\nhttps://www.google.com/maps/search/?api=1&query=9.0765,7.3986",
    );
    expect(composed?.link).toBe(
      `sms:+2347037654321,+2348031234567?body=${encodeURIComponent(composed?.text ?? "")}`,
    );
    expect(findIndiscreetWords(composed?.text ?? "")).toEqual([]);
  });

  it("with her location turned off, the group SMS carries no map link", () => {
    const composed = composeMedicalHelpRequest({ recipients: [ada, mum], location: null });

    expect(composed?.text).toBe("I need medical help. Please call me or come now.");
    expect(composed?.link).not.toContain("google.com/maps");
  });

  it("when online with an On it link, the one group message carries that link after the map link", () => {
    const onIt = "https://forher.example/on-it/abc123";
    const composed = composeMedicalHelpRequest({ recipients: [mum], location: here, onItLink: onIt });

    expect(composed?.text).toBe(
      `I need medical help. Please call me or come now.\nhttps://www.google.com/maps/search/?api=1&query=9.0765,7.3986\n${onIt}`,
    );
  });

  it("uses the usual medical-help wording for the whole group, not one member's own wording: one message cannot carry a different wording per person (#48)", () => {
    const composed = composeMedicalHelpRequest({
      recipients: [{ ...ada, wording: { "medical-help": "Ada, abeg come now now." } }, mum],
      location: null,
    });

    expect(composed?.text).toBe("I need medical help. Please call me or come now.");
  });

  it("composes nothing when her Support Circle is empty", () => {
    expect(composeMedicalHelpRequest({ recipients: [], location: here })).toBeNull();
  });

  it("the WhatsApp live-location message offered afterwards is discreetly worded too", () => {
    expect(findIndiscreetWords(en.comfort.liveLocationMessage)).toEqual([]);
  });

  it("the one group link is one Dispatch accepts", () => {
    const { dispatch, opened } = createRecordingDispatch();
    const composed = composeMedicalHelpRequest({ recipients: [ada, mum], location: here });

    dispatch.open(composed?.link ?? "");

    expect(opened).toEqual([composed?.link]);
  });
});
