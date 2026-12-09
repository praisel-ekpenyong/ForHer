import { describe, expect, it } from "vitest";
import { createRecordingDispatch } from "./dispatch.ts";

describe("Dispatch", () => {
  it("records every link opened through it, in order, instead of leaving the app", () => {
    const { dispatch, opened } = createRecordingDispatch();

    dispatch.open("tel:112");
    dispatch.open("https://wa.me/2348012345678?text=Please%20call%20me");

    expect(opened).toEqual([
      "tel:112",
      "https://wa.me/2348012345678?text=Please%20call%20me",
    ]);
  });

  it.each([
    "sms:+2348012345678,+2348087654321?body=Please%20call%20me",
    "tel:112",
    "https://wa.me/2348012345678?text=Check%20on%20me",
    "https://www.google.com/maps/search/?api=1&query=9.0765,7.3986",
  ])("opens %s", (link) => {
    const { dispatch, opened } = createRecordingDispatch();

    dispatch.open(link);

    expect(opened).toEqual([link]);
  });

  it.each([
    "javascript:alert(1)",
    "http://wa.me/2348012345678",
    "https://example.com/track?u=1",
    "https://wa.me.example.com/2348012345678",
    "mailto:someone@example.com",
    "not a link",
  ])("refuses to open %s, which is not a link ForHer sends", (link) => {
    const { dispatch, opened } = createRecordingDispatch();

    expect(() => { dispatch.open(link); }).toThrow(/not an outbound link/);
    expect(opened).toEqual([]);
  });
});
