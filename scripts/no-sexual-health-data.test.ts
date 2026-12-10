import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * ADR-0007: no fields for sexual activity, pregnancy tests or contraception
 * exist anywhere — not in what a Log holds on the phone, not in what sync
 * sends, and not in the server table. Comments may say why (and may name the
 * forbidden things), so they are stripped before the check.
 */
const FORBIDDEN_FIELDS = [
  "sexual_activity",
  "sexualActivity",
  "sexual_health",
  "pregnancy_test",
  "pregnancyTest",
  "contraception",
  "contraceptive",
  "fertile_window",
  "fertileWindow",
  "fertility",
  "ovulation",
];

function withoutComments(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      const sqlComment = line.indexOf("--");
      const trimmed = line.trimStart();
      if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return "";
      return sqlComment === -1 ? line : line.slice(0, sqlComment);
    })
    .join("\n");
}

function read(relativePath: string): string {
  return withoutComments(readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8"));
}

describe("Logs hold no sexual-health data (ADR-0007)", () => {
  it("the phone's Logs, their sync, and the server table have no such fields", () => {
    const surfaces = [
      read("src/logs/logs.ts"),
      read("src/logs/PeriodCalendar.tsx"),
      read("src/sync/logSync.ts"),
      read("src/sync/supabaseLogServer.ts"),
      read("supabase/migrations/20261211000003_logs_and_cycle_info.sql"),
      read("src/account/cycleInfo.ts"),
    ];

    for (const field of FORBIDDEN_FIELDS) {
      for (const surface of surfaces) {
        expect(surface.toLowerCase()).not.toContain(field.toLowerCase());
      }
    }
  });
});
