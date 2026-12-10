import { describe, expect, it } from "vitest";
import { findIndiscreetWords } from "../privacy/discreet.ts";
import { circleMemberNameFrom } from "./name.ts";
import { MESSAGE_KINDS, defaultWording, messageText } from "./wording.ts";

const ada = { name: "Ada", wording: {} };

describe("Message wording (spec, stories 53 and 54)", () => {
  it.each(MESSAGE_KINDS)("the default %s wording never mentions periods", (kind) => {
    const text = messageText(kind, ada);

    expect(text.length).toBeGreaterThan(0);
    expect(findIndiscreetWords(text)).toEqual([]);
  });

  it("the default Circle Invite greets the Circle Member and says why she was added", () => {
    expect(messageText("circle-invite", ada)).toBe(
      "Hi Ada, I've added you as someone I can call on when I'm not feeling well. If I ever send you a short message asking for help, that's why.",
    );
  });

  it("with no name typed, the Circle Invite placeholder does not greet an empty name", () => {
    const unnamed =
      "Hi, I've added you as someone I can call on when I'm not feeling well. If I ever send you a short message asking for help, that's why.";

    expect(defaultWording("circle-invite", circleMemberNameFrom(""))).toBe(unnamed);
    expect(defaultWording("circle-invite", null)).toBe(unnamed);
    expect(defaultWording("circle-invite", "   ")).toBe(unnamed);
  });

  it.each(MESSAGE_KINDS)("with no name typed, the %s placeholder reads correctly", (kind) => {
    const text = defaultWording(kind, circleMemberNameFrom(""));

    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toContain(" ,");
    expect(text).not.toContain("  ");
    expect(text).not.toContain("{{");
    expect(findIndiscreetWords(text)).toEqual([]);
  });

  it("uses her own wording for this Circle Member, and only for the kinds she changed", () => {
    const mum = { name: "Mum", wording: { "call-me": "Mummy, abeg call me when you fit." } };

    expect(messageText("call-me", mum)).toBe("Mummy, abeg call me when you fit.");
    expect(messageText("call-me", ada)).toBe("Please call me when you can.");
    expect(messageText("bring-food", mum)).toBe(messageText("bring-food", ada));
  });

  it("falls back to the usual wording when her own is left blank", () => {
    const blank = { name: "Bisi", wording: { "check-on-me": "   " } };

    expect(messageText("check-on-me", blank)).toBe(messageText("check-on-me", ada));
  });
});
