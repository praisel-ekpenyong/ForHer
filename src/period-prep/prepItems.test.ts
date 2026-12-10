import { describe, expect, it } from "vitest";
import type { CircleMember } from "../circle/circleMembers.ts";
import { createRecordingDispatch } from "../dispatch/dispatch.ts";
import { ESSENTIALS } from "../meals/essentials.ts";
import { findIndiscreetWords } from "../privacy/discreet.ts";
import {
  circleHeadsUpLink,
  essentialsForPrep,
  headsUpMembers,
  likedMealsForPrep,
} from "./prepItems.ts";

// What the Period Prep screen shows (issue #16): a restock reminder for the
// essentials she uses, 2–3 meals she has liked, and a Circle Heads-up prompt
// for opted-in Circle Members only. Expected links are literals, and every
// heads-up text must never mention periods (GLOSSARY).

const meals = [
  { id: "pepper-soup", title: "Pepper soup" },
  { id: "moi-moi", title: "Moi moi" },
  { id: "beans-and-plantain", title: "Beans and plantain" },
  { id: "efo-riro", title: "Efo riro with fish" },
];

const member = (overrides: Partial<CircleMember> = {}): CircleMember => ({
  id: "member-1",
  name: "Ada",
  phone: "+2348012345678",
  channel: "whatsapp",
  wording: {},
  headsUp: true,
  updatedAt: "2026-12-10T09:00:00Z",
  ...overrides,
});

describe("Period Prep screen items (issue #16)", () => {
  it("shows 2–3 of the meals she liked, in the order she liked them, ignoring unknown ids", () => {
    expect(
      likedMealsForPrep(["efo-riro", "gone-meal", "moi-moi", "pepper-soup", "beans-and-plantain"], meals).map(
        (meal) => meal.id,
      ),
    ).toEqual(["efo-riro", "moi-moi", "pepper-soup"]);
  });

  it("shows nothing when no liked meal is known yet", () => {
    expect(likedMealsForPrep(undefined, meals)).toEqual([]);
    expect(likedMealsForPrep(["gone-meal"], meals)).toEqual([]);
    expect(likedMealsForPrep(["moi-moi"], [])).toEqual([]);
  });

  it("reminds her only about essentials she said she uses, in catalogue order", () => {
    expect(essentialsForPrep(["pain-relief", "pads", "gone-thing"], ESSENTIALS)).toEqual(["pads", "pain-relief"]);
    expect(essentialsForPrep(undefined, ESSENTIALS)).toEqual([]);
  });

  it("prompts a Circle Heads-up only for members she opted in", () => {
    const ada = member();
    const bisi = member({ id: "member-2", name: "Bisi", headsUp: false });
    const chi = member({ id: "member-3", name: "Chi", channel: "sms" });

    expect(headsUpMembers([ada, bisi, chi])).toEqual([ada, chi]);
    expect(headsUpMembers(undefined)).toEqual([]);
  });

  it("the Heads-up opens her WhatsApp with the discreet pre-filled wording", () => {
    const { dispatch, opened } = createRecordingDispatch();

    dispatch.open(circleHeadsUpLink(member()));

    expect(opened).toEqual([
      "https://wa.me/2348012345678?text=" +
        encodeURIComponent(
          "Hi Ada, I wanted to let you know I may not be feeling well over the next few days. A check-in would mean a lot.",
        ),
    ]);
    const text = decodeURIComponent((opened[0] ?? "").split("?text=")[1] ?? "");
    expect(findIndiscreetWords(text)).toEqual([]);
  });

  it("the Heads-up opens SMS with her own wording when she wrote some for this member", () => {
    const { dispatch, opened } = createRecordingDispatch();
    const mum = member({
      name: "Mum",
      channel: "sms",
      wording: { "circle-heads-up": "Mummy, I may not feel well soon. Abeg check on me." },
    });

    dispatch.open(circleHeadsUpLink(mum));

    expect(opened).toEqual([
      "sms:+2348012345678?body=" + encodeURIComponent("Mummy, I may not feel well soon. Abeg check on me."),
    ]);
  });
});
