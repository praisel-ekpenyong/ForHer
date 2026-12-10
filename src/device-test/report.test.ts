import { describe, expect, it } from "vitest";
import { testRows } from "./links.ts";
import { buildReport } from "./report.ts";

describe("device-test report", () => {
  it("starts with the device string and lists every row, with time and note", () => {
    const report = buildReport({
      device: "Tecno Spark 20 · Android 14.0.0 · Google Chrome 120",
      pageUrl: "https://example.test/device-test",
      startedAt: "2026-12-10T15:59:00.000Z",
      outcomes: { tel: { at: "2026-12-10T16:00:00.000Z", note: "" } },
      notes: { tel: "opened dialler" },
    });

    const lines = report.split("\n");
    expect(lines[0]).toBe("Device: Tecno Spark 20 · Android 14.0.0 · Google Chrome 120");
    expect(report).toContain("Row | Tapped at | Note");
    expect(report).toContain("Phone call | 2026-12-10T16:00:00.000Z | opened dialler");
    expect(report).toContain("Share a small PDF on WhatsApp (Web Share) | not tapped | ");
    for (const row of testRows()) {
      expect(report).toContain(`${row.label} | `);
    }
  });

  it("keeps an automatic result and the tester's note in the same column", () => {
    const report = buildReport({
      device: "d",
      pageUrl: "p",
      startedAt: "s",
      outcomes: { "web-share-pdf": { at: "t", note: "Web Share of files not supported" } },
      notes: { "web-share-pdf": "try again with WhatsApp open" },
    });

    expect(report).toContain(
      "Share a small PDF on WhatsApp (Web Share) | t | Web Share of files not supported — try again with WhatsApp open",
    );
  });
});
