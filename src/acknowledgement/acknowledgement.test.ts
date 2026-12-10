import { describe, expect, it } from "vitest";
import { requestTextFor, type AcknowledgementRequestInfo } from "./acknowledgement.ts";

const info = (overrides: Partial<AcknowledgementRequestInfo> = {}): AcknowledgementRequestInfo => ({
  displayName: "Adaeze",
  requestText: "Please call me when you can.",
  kind: "call-me",
  acknowledged: false,
  ...overrides,
});

describe("the text on the Acknowledgement page (issue #12)", () => {
  it("shows the discreet request text exactly as it was sent", () => {
    expect(requestTextFor(info())).toBe("Please call me when you can.");
    // Her own wording for this Circle Member, sent with the message, is what she asked for.
    expect(requestTextFor(info({ requestText: "Mum, please ring me.", kind: "call-me" }))).toBe("Mum, please ring me.");
  });

  it("falls back to the usual discreet wording for the kind when a request carries no stored text", () => {
    expect(requestTextFor(info({ requestText: null }))).toBe("Please call me when you can.");
    expect(requestTextFor(info({ requestText: "  ", kind: "bring-food" }))).toBe(
      "I'm not feeling well. Could you bring me something to eat?",
    );
  });

  it("shows nothing when the kind is not one a Support Request can be", () => {
    expect(requestTextFor(info({ requestText: null, kind: "medical-help" }))).toBe(
      "I need medical help. Please call me or come now.",
    );
    expect(requestTextFor(info({ requestText: null, kind: "something-else" }))).toBe("");
  });
});
