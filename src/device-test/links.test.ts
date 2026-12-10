import { describe, expect, it } from "vitest";
import { linkShapes, supportRequestMessage, testRows } from "./links.ts";

function shape(id: string) {
  const found = linkShapes().find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no link shape ${id}`);
  return found;
}

describe("device-test link shapes", () => {
  it("builds a discreet representative message with an On it link, a Maps link and a line break", () => {
    const message = supportRequestMessage();

    expect(message).toContain("\n");
    expect(message).toContain("https://forherapp.pages.dev/on-it/");
    expect(message).toContain("https://www.google.com/maps/");
    // Discreet wording, never period words (spec, story 53).
    expect(message.toLowerCase()).not.toMatch(/period|menstru|cycle|cramp/);
  });

  it("offers every link shape the composer will hand to Dispatch, plus the Web Share row", () => {
    expect(linkShapes().map((candidate) => candidate.id)).toEqual([
      "sms-single",
      "sms-comma",
      "sms-semicolon",
      "wa-me",
      "tel",
    ]);
    expect(testRows().map((row) => row.id)).toEqual([
      "sms-single",
      "sms-comma",
      "sms-semicolon",
      "wa-me",
      "tel",
      "web-share-pdf",
    ]);
  });

  it("puts the message in the sms body, encoded once", () => {
    const body = encodeURIComponent(supportRequestMessage());
    expect(shape("sms-single").link).toBe(`sms:+2348012345678?body=${body}`);
    expect(shape("sms-comma").link).toBe(`sms:+2348012345678,+2348087654321?body=${body}`);
    expect(shape("sms-semicolon").link).toBe(`sms:+2348012345678;+2348087654321?body=${body}`);
  });

  it("puts the message in wa.me text, with the number in international form without the plus", () => {
    expect(shape("wa-me").link).toBe(
      `https://wa.me/2348012345678?text=${encodeURIComponent(supportRequestMessage())}`,
    );
  });

  it("builds a tel: link to one number", () => {
    expect(shape("tel").link).toBe("tel:+2348012345678");
  });

  it.each(linkShapes().map((candidate) => candidate.link))("is a link Dispatch accepts: %s", (link) => {
    expect(URL.canParse(link)).toBe(true);
  });
});
