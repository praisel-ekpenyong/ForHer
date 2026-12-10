import { describe, expect, it } from "vitest";
import { buildSamplePdf } from "./pdf.ts";

describe("device-test PDF", () => {
  it("is a small, valid one-page PDF that Web Share can send", async () => {
    const pdf = buildSamplePdf();

    expect(pdf.type).toBe("application/pdf");
    const text = await pdf.text();
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("ForHer device test");
    // Small enough to share over WhatsApp without a second thought.
    expect(pdf.size).toBeLessThan(2_000);
  });
});
