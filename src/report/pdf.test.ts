import { describe, expect, it } from "vitest";
import type { DoctorReport } from "./reportData.ts";
import { doctorReportPdf } from "./pdf.ts";

/**
 * The Doctor Report as a PDF file (issue #17), generated on the phone from
 * local data. The seam is the file itself: these tests read the bytes the
 * way a doctor's viewer would, so the content streams stay uncompressed
 * and the cross-reference table must point where it claims.
 */

function asText(bytes: Uint8Array): string {
  return [...bytes].map((byte) => String.fromCharCode(byte)).join("");
}

function report(partial: Partial<DoctorReport> = {}): DoctorReport {
  return {
    from: "2026-11-01",
    to: "2026-12-10",
    displayName: "Adaeze",
    typicalCycleLength: 28,
    cycles: [{ start: "2026-11-26", lengthDays: 28 }],
    periodDays: ["2026-11-26", "2026-11-27"],
    days: [
      {
        date: "2026-11-26",
        flow: "Medium",
        painScore: 7,
        painLocations: ["Lower belly"],
        symptoms: ["Headache", "Zobo days"],
        mood: "Low",
        painReliefTaken: true,
        notes: "Rested at home.",
      },
      {
        date: "2026-12-05",
        flow: null,
        painScore: 3,
        painLocations: [],
        symptoms: ["Nausea"],
        mood: null,
        painReliefTaken: false,
        notes: null,
      },
    ],
    ...partial,
  };
}

describe("doctorReportPdf", () => {
  it("is a PDF a viewer can open: header, EOF marker and a true cross-reference table", () => {
    const bytes = doctorReportPdf(report());
    const text = asText(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);

    const xrefAt = Number(/startxref\s+(\d+)/.exec(text)?.[1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe("xref");
    const entryLines = text
      .slice(xrefAt)
      .split("\n")
      .filter((line) => /^\d{10} \d{5} [nf] ?$/.test(line));
    for (const [objectNumber, line] of entryLines.entries()) {
      if (/ f ?$/.test(line)) continue;
      const offset = Number(line.slice(0, 10));
      expect(text.slice(offset, offset + 20), `object ${objectNumber}`).toMatch(
        new RegExp(String(objectNumber) + String.raw` 0 obj`),
      );
    }
    expect(entryLines.length).toBeGreaterThan(3);
  });

  it("says who the report is for, the period it covers and her usual cycle length", () => {
    const text = asText(doctorReportPdf(report()));
    expect(text).toContain("ForHer Doctor Report");
    expect(text).toContain("Name: Adaeze");
    expect(text).toContain("Report period: 2026-11-01 to 2026-12-10");
    expect(text).toContain("Usual cycle length: 28 days");
  });

  it("lists her cycles, her period days, and what she logged each day", () => {
    const text = asText(doctorReportPdf(report()));
    expect(text).toContain("Cycles");
    expect(text).toContain("2026-11-26: 28 days");
    expect(text).toContain("Period days");
    expect(text).toContain("2026-11-26, 2026-11-27");
    expect(text).toContain("Daily Log");
    expect(text).toContain("Flow: Medium");
    expect(text).toContain("Pain: 7/10");
    expect(text).toContain("Where it hurts: Lower belly");
    expect(text).toContain("Symptoms: Headache, Zobo days");
    expect(text).toContain("Mood: Low");
    expect(text).toContain("Pain relief: Yes");
    expect(text).toContain("Notes: Rested at home.");
    expect(text).toContain("Pain relief: No");
  });

  it("escapes brackets and backslashes in her notes so the text survives intact", () => {
    const text = asText(
      doctorReportPdf(
        report({
          days: [
            {
              date: "2026-11-26",
              flow: null,
              painScore: null,
              painLocations: [],
              symptoms: [],
              mood: null,
              painReliefTaken: null,
              notes: "It (really) hurt \\ a lot",
            },
          ],
        }),
      ),
    );
    expect(text).toContain(String.raw`\(really\)`);
    expect(text).toContain(String.raw`\\`);
  });

  it("wraps long lines instead of running off the page, and still says it all", () => {
    const longNotes = "Rested at home all day. ".repeat(12).trim();
    const text = asText(
      doctorReportPdf(
        report({
          days: [
            {
              date: "2026-11-26",
              flow: null,
              painScore: null,
              painLocations: [],
              symptoms: [],
              mood: null,
              painReliefTaken: null,
              notes: longNotes,
            },
          ],
        }),
      ),
    );
    const shownLines = [...text.matchAll(/\((?:\\.|[^()\\])*\) Tj/g)].map((match) => match[0]);
    expect(shownLines.length).toBeGreaterThan(1);
    for (const line of shownLines) expect(line.length).toBeLessThanOrEqual(110);
    const joined = shownLines.join(" ");
    expect(joined).toContain("Rested at home all day.");
    expect(joined.trimEnd()).toContain("Rested at home all day.");
  });

  it("flows onto more pages when there is a lot to say", () => {
    const manyDays = Array.from({ length: 120 }, (_, index) => ({
      date: `2026-11-${String(index + 1).padStart(2, "0")}`,
      flow: null,
      painScore: 5,
      painLocations: [],
      symptoms: ["Headache"],
      mood: null,
      painReliefTaken: null,
      notes: "Ate well and walked.",
    }));
    const text = asText(doctorReportPdf(report({ days: manyDays })));
    const pages = text.match(/\/Type \/Page(?![s])/g) ?? [];
    expect(pages.length).toBeGreaterThanOrEqual(3);
  });

  it("still writes an honest empty report, and says nothing was logged", () => {
    const text = asText(
      doctorReportPdf(
        report({ displayName: null, typicalCycleLength: null, cycles: [], periodDays: [], days: [] }),
      ),
    );
    expect(text).toContain("No cycles starting in this period.");
    expect(text).toContain("No period days logged in this period.");
    expect(text).toContain("No days logged in this period.");
    expect(text).not.toContain("Usual cycle length");
  });

  it("keeps ordinary accented letters and replaces what the page font cannot say", () => {
    const text = asText(
      doctorReportPdf(
        report({
          days: [
            {
              date: "2026-11-26",
              flow: null,
              painScore: null,
              painLocations: [],
              symptoms: [],
              mood: null,
              painReliefTaken: null,
              notes: "café mornings 😀 were fine",
            },
          ],
        }),
      ),
    );
    expect(text).toContain("café mornings");
    expect(text).toContain("? were fine");
  });
});
