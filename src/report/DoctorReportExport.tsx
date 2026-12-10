import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Profile } from "../account/account.ts";
import { parseCalendarDate, todayInNigeria, type CalendarDate } from "../account/age.ts";
import { useClock } from "../app/services.tsx";
import { recordEvent } from "../events/events.ts";
import { cycleRules } from "../cycle/rules.ts";
import { loadCustomSymptoms } from "../logs/customSymptoms.ts";
import { loadLogs } from "../logs/logs.ts";
import { buildDoctorReport, addDays } from "./reportData.ts";
import { loadRawExport, rawExportJson } from "./exportData.ts";
import { doctorReportPdf } from "./pdf.ts";
import { DocumentIcon } from "../ui/icons.tsx";
import { defaultShareEnvironment, jsonFilename, pdfFilename, shareOrDownload, type ShareOutcome } from "./share.ts";


/** The last 90 days, as the report range she starts from. */
const DEFAULT_RANGE_DAYS = 89;

/**
 * Her Doctor Report and raw data export (issue #17), from Your account.
 * Both are free (ADR-0004: raw data export and a basic Doctor Report are
 * never paywalled) and made on this phone from her local Logs, so they
 * work offline. The report is shared through the Web Share API where the
 * phone supports it and downloaded otherwise; the JSON is downloaded.
 */
export function DoctorReportExport({ profile }: { profile: Profile | null }) {
  const { t } = useTranslation();
  const clock = useClock();
  const today = todayInNigeria(clock.now());
  const [from, setFrom] = useState<CalendarDate>(() => addDays(todayInNigeria(clock.now()), -DEFAULT_RANGE_DAYS));
  const [to, setTo] = useState<CalendarDate>(today);
  const [busy, setBusy] = useState(false);
  const [invalidRange, setInvalidRange] = useState(false);
  const [failed, setFailed] = useState(false);
  const [outcome, setOutcome] = useState<ShareOutcome | "exported" | null>(null);
  // Her Profile when it loaded; without it (offline) the report simply
  // carries no name and no stated cycle length.
  const displayName = profile?.displayName ?? null;
  const cycleInfo = profile?.cycleInfo ?? { lastPeriodStart: null, typicalCycleLength: null };

  const rangeIsValid = parseCalendarDate(from) !== null && parseCalendarDate(to) !== null && from <= to;

  const onCreateReport = async () => {
    setInvalidRange(false);
    setFailed(false);
    setOutcome(null);
    if (!rangeIsValid) {
      setInvalidRange(true);
      return;
    }
    setBusy(true);
    try {
      const logs = await loadLogs();
      const customSymptoms = await loadCustomSymptoms();
      const cycles = cycleRules({
        flowDays: logs.filter((log) => log.flow !== null).map((log) => log.date),
        typicalCycleLength: cycleInfo.typicalCycleLength,
        lastPeriodStart: cycleInfo.lastPeriodStart,
        today: to,
      }).pastCycles;
      const report = buildDoctorReport({
        range: { from, to },
        logs,
        customSymptoms,
        cycles,
        displayName,
        typicalCycleLength: cycleInfo.typicalCycleLength,
      });
      const bytes = doctorReportPdf(report);
      // Pilot event (issue #20): the report was generated (whether she then
      // shares it, saves it or cancels the share sheet). Best-effort and
      // queued on this phone: it can never break making her report.
      await recordEvent("doctor-report-generated", clock.now());
      const blob = new Blob([bytes], { type: "application/pdf" });
      setOutcome(await shareOrDownload(blob, pdfFilename(from, to), defaultShareEnvironment()));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const onExportJson = async () => {
    setInvalidRange(false);
    setFailed(false);
    setOutcome(null);
    setBusy(true);
    try {
      const exportedAt = clock.now().toISOString();
      const exported = await loadRawExport(profile, exportedAt);
      const blob = new Blob([rawExportJson(exported)], { type: "application/json" });
      defaultShareEnvironment().download(blob, jsonFilename(exportedAt));
      setOutcome("exported");
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel flex flex-col gap-3">
      <h2 id="doctor-report" className="h-section flex items-center gap-2.5">
        <DocumentIcon className="size-6 shrink-0 text-ink-soft" />
        {t("report.title")}
      </h2>
      <p className="text-[0.9375rem] text-muted">{t("report.intro")}</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="field-label">
          {t("report.from")}
          <input
            type="date"
            aria-label={t("report.from")}
            value={from}
            onChange={(event) => { setFrom(event.target.value); }}
            className="field tabular px-3"
          />
        </label>
        <label className="field-label">
          {t("report.to")}
          <input
            type="date"
            aria-label={t("report.to")}
            value={to}
            onChange={(event) => { setTo(event.target.value); }}
            className="field tabular px-3"
          />
        </label>
      </div>
      {invalidRange && <p role="alert" className="note-error">{t("report.invalidRange")}</p>}
      {failed && <p role="alert" className="note-error">{t("report.failed")}</p>}
      {outcome === "shared" && <p role="status" className="note-ok">{t("report.shared")}</p>}
      {outcome === "downloaded" && <p role="status" className="note-ok">{t("report.saved")}</p>}
      {outcome === "cancelled" && <p role="status" className="rounded-[var(--radius-control)] bg-canvas px-4 py-3 text-ink-soft">{t("report.cancelled")}</p>}
      {outcome === "exported" && <p role="status" className="note-ok">{t("report.exported")}</p>}
      <button type="button" onClick={() => { void onCreateReport(); }} disabled={busy} className="btn btn-primary btn-block mt-1">
        {t("report.create")}
      </button>
      <button type="button" onClick={() => { void onExportJson(); }} disabled={busy} className="btn btn-secondary btn-block">
        {t("report.exportJson")}
      </button>
    </section>
  );
}
