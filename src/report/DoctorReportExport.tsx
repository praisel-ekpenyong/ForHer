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
import { defaultShareEnvironment, jsonFilename, pdfFilename, shareOrDownload, type ShareOutcome } from "./share.ts";

const field = "rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-lg";
const button =
  "w-full rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-50";
const quietButton =
  "w-full rounded-2xl border border-berry-700 px-6 py-3 text-lg font-semibold text-berry-800 active:bg-berry-700/10 disabled:opacity-50";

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
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-2xl font-semibold text-berry-800">{t("report.title")}</h2>
      <p>{t("report.intro")}</p>
      <label className="flex flex-col gap-1">
        {t("report.from")}
        <input
          type="date"
          aria-label={t("report.from")}
          value={from}
          onChange={(event) => { setFrom(event.target.value); }}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        {t("report.to")}
        <input
          type="date"
          aria-label={t("report.to")}
          value={to}
          onChange={(event) => { setTo(event.target.value); }}
          className={field}
        />
      </label>
      {invalidRange && <p role="alert">{t("report.invalidRange")}</p>}
      {failed && <p role="alert">{t("report.failed")}</p>}
      {outcome === "shared" && <p role="status">{t("report.shared")}</p>}
      {outcome === "downloaded" && <p role="status">{t("report.saved")}</p>}
      {outcome === "cancelled" && <p role="status">{t("report.cancelled")}</p>}
      {outcome === "exported" && <p role="status">{t("report.exported")}</p>}
      <button type="button" onClick={() => { void onCreateReport(); }} disabled={busy} className={button}>
        {t("report.create")}
      </button>
      <button type="button" onClick={() => { void onExportJson(); }} disabled={busy} className={quietButton}>
        {t("report.exportJson")}
      </button>
    </section>
  );
}
