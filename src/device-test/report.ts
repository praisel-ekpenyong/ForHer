import { DEVICE_TEST_COPY } from "./copy.ts";
import { testRows } from "./links.ts";

/**
 * The device test's record of what happened, kept apart from the screen so the
 * report format can be tested without a browser. Test-only; removed from the
 * PR before it merges.
 */

export interface Outcome {
  at: string;
  note: string;
}

export interface SavedReport {
  outcomes: Record<string, Outcome>;
  notes: Record<string, string>;
}

export interface ReportInput {
  device: string;
  pageUrl: string;
  startedAt: string;
  outcomes: Readonly<Record<string, Outcome>>;
  notes: Readonly<Record<string, string>>;
}

export const REPORT_STORAGE_KEY = "forher-device-test-report";

export function emptyReport(): SavedReport {
  return { outcomes: {}, notes: {} };
}

export function readSaved(): SavedReport {
  try {
    const raw = localStorage.getItem(REPORT_STORAGE_KEY);
    if (!raw) return emptyReport();
    const parsed = JSON.parse(raw) as Partial<SavedReport>;
    return { outcomes: parsed.outcomes ?? {}, notes: parsed.notes ?? {} };
  } catch {
    return emptyReport();
  }
}

export function saveSaved(saved: SavedReport): void {
  localStorage.setItem(REPORT_STORAGE_KEY, JSON.stringify(saved));
}

export function clearSaved(): void {
  localStorage.removeItem(REPORT_STORAGE_KEY);
}

/** A plain-text table headed by the device string, so a pasted report is self-identifying. */
export function buildReport({ device, pageUrl, startedAt, outcomes, notes }: ReportInput): string {
  return [
    `${DEVICE_TEST_COPY.reportDevice}: ${device}`,
    DEVICE_TEST_COPY.documentTitle,
    `${DEVICE_TEST_COPY.reportPage}: ${pageUrl}`,
    `${DEVICE_TEST_COPY.reportStarted}: ${startedAt}`,
    "",
    DEVICE_TEST_COPY.reportHeader,
    ...testRows().map((row) => {
      const outcome = outcomes[row.id];
      const note = [outcome?.note, notes[row.id]].filter(Boolean).join(" — ");
      return `${row.label} | ${outcome?.at ?? DEVICE_TEST_COPY.notTapped} | ${note}`;
    }),
  ].join("\n");
}
