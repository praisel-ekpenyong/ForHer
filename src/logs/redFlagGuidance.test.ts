import { describe, expect, it } from "vitest";
import { bundled, shippable } from "../content/content.ts";
import { en } from "../i18n/en.ts";
import { PRESET_SYMPTOM_IDS } from "./logs.ts";
import { matchingRedFlags } from "./redFlagGuidance.ts";

describe("Red Flags in a Log (issue #8)", () => {
  it("matches a logged symptom id against the versioned Red Flag content", () => {
    expect(matchingRedFlags(["fainting"], bundled.redFlags).map((flag) => flag.id)).toEqual(["fainting"]);
    expect(matchingRedFlags(["fever"], bundled.redFlags).map((flag) => flag.id)).toEqual(["fever"]);
  });

  it("keeps the content order and lists each matched Red Flag once", () => {
    expect(matchingRedFlags(["fever", "headache", "fainting", "fever"], bundled.redFlags).map((flag) => flag.id)).toEqual([
      "fainting",
      "fever",
    ]);
  });

  it("does not match an ordinary symptom, a custom symptom id, or an empty Log", () => {
    // A custom symptom is picked by its made-up uuid, never by its name, so
    // even one she calls "Fever" cannot trigger this by accident.
    const customSymptomId = "3f9c1e62-7a4b-4c2d-9e01-0123456789ab";

    expect(matchingRedFlags(["headache"], bundled.redFlags)).toEqual([]);
    expect(matchingRedFlags([customSymptomId], bundled.redFlags)).toEqual([]);
    expect(matchingRedFlags([], bundled.redFlags)).toEqual([]);
  });

  it("every Red Flag can be logged: its id is a preset symptom with a label", () => {
    expect(bundled.redFlags.length).toBeGreaterThan(0);
    for (const flag of bundled.redFlags) {
      expect(PRESET_SYMPTOM_IDS).toContain(flag.id);
      expect(en.logs.symptomsList[flag.id as keyof typeof en.logs.symptomsList]).toBeTruthy();
    }
  });

  it("the guidance she sees names no condition and gives no medication or dose (ADR-0002)", () => {
    const guidance = [
      en.logs.redFlags.heading,
      en.logs.redFlags.body,
      en.logs.redFlags.call112,
      en.logs.redFlags.hospitalsHeading,
      en.logs.redFlags.findingHospitals,
      ...bundled.redFlags.map((flag) => flag.text),
    ];
    // Naming a condition would be a diagnosis; naming a drug or a dose is
    // medication guidance. ForHer does neither: she is pointed to medical
    // help instead.
    const forbidden = [
      /\bdiagnos/i,
      /\b(endometriosis|fibroids?|ectopic|anaemia|anemia|infection|pcos)\b/i,
      /\b(ibuprofen|paracetamol|acetaminophen|aspirin|diclofenac)\b/i,
      /\bdos(e|age|ing|ed)\b/i,
      /\b\d+\s*mg\b/i,
      /\b\d+\s*(tablets?|capsules?|pills?)\b/i,
    ];

    expect(guidance.every((text) => text.trim().length > 0)).toBe(true);
    expect(en.logs.redFlags.body).toContain("112");
    for (const text of guidance) {
      for (const pattern of forbidden) {
        expect(text).not.toMatch(pattern);
      }
    }
  });

  it("ships the signed-off Red Flags in a production build", () => {
    // Version 1 was signed off by Dr James Smith on 2026-12-10, so the
    // production build (no placeholders allowed) still ships every flag.
    const productionFlags = shippable(bundled.redFlags, { allowPlaceholders: false });

    expect(productionFlags.map((flag) => flag.id)).toEqual([
      "fainting",
      "heavy-bleeding",
      "unusual-pain",
      "pregnancy",
      "fever",
    ]);
    expect(matchingRedFlags(["fainting"], productionFlags).map((flag) => flag.id)).toEqual(["fainting"]);
    // With no content at all there is still nothing to match.
    expect(matchingRedFlags(["fainting"], [])).toEqual([]);
  });
});
