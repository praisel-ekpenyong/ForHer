import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { todayInNigeria } from "../account/age.ts";
import { useClock } from "../app/services.tsx";
import { shipped } from "../content/content.ts";
import { LOCALE } from "../i18n/i18n.ts";
import { addMonths, daysOfMonth, leadingBlankDays, monthOf } from "./calendar.ts";
import { matchingRedFlags } from "./redFlagGuidance.ts";
import { RedFlagGuidance } from "./RedFlagGuidance.tsx";
import {
  createCustomSymptom,
  customSymptomNameFrom,
  removeCustomSymptom,
  renameCustomSymptom,
  useCustomSymptoms,
} from "./customSymptoms.ts";
import {
  FLOW_LEVELS,
  MOODS,
  PAIN_LOCATIONS,
  PAIN_SCORE_MAX,
  PAIN_SCORE_MIN,
  PRESET_SYMPTOM_IDS,
  removeFlowForDate,
  removeLogForDate,
  setFlowForDate,
  updateLogForDate,
  useLogs,
  type LogFlow,
  type LogMood,
  type PainLocation,
} from "./logs.ts";

const monthTitleFormat = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
// 1 June 2026 is a Monday: the week's first day, for the weekday headings.
const weekdayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: "short", timeZone: "UTC" });
const MONDAY = Date.UTC(2026, 5, 1);
const PAIN_SCORES = Array.from(
  { length: PAIN_SCORE_MAX - PAIN_SCORE_MIN + 1 },
  (_, index) => PAIN_SCORE_MIN + index,
);

function utcDate(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

const toggleButtonClass = (pressed: boolean) =>
  [
    "rounded-2xl px-4 py-3 text-lg font-semibold",
    pressed ? "bg-berry-700 text-white active:bg-berry-800" : "border-2 border-berry-700 text-berry-800",
  ].join(" ");

const fieldClass =
  "w-full rounded-xl border-2 border-ink-700/40 bg-white px-4 py-3 text-lg text-ink-700";
const smallButtonClass =
  "rounded-xl border-2 border-berry-700 px-3 py-2 font-semibold text-berry-800";

/**
 * Her daily Log on a calendar (issues #5 and #7). Each day holds at most one
 * Log: tapping a day lets her record or change its flow, pain and where it
 * hurts, symptoms (preset and her own), mood, whether she took pain relief
 * (yes/no only), and notes, or remove the day's Log. Logging a Red Flag
 * symptom also shows medical-help guidance at once (issue #8). Tapping a selected
 * choice again clears it. Today and past days can be logged; a day that has
 * not happened yet cannot. Everything is written on this phone first and
 * syncs in the background (src/sync).
 */
export function PeriodCalendar() {
  const { t } = useTranslation();
  const clock = useClock();
  const today = todayInNigeria(clock.now());
  const logs = useLogs();
  const customSymptoms = useCustomSymptoms();
  const [month, setMonth] = useState(() => monthOf(today));
  const [selected, setSelected] = useState(today);
  const [notesDraft, setNotesDraft] = useState("");
  const [newSymptomName, setNewSymptomName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const byDate = useMemo(
    () => new Map((logs ?? []).map((log) => [log.date, log])),
    [logs],
  );
  const selectedLog = byDate.get(selected);
  const matchedRedFlags = matchingRedFlags(selectedLog?.symptomIds ?? [], shipped.redFlags);
  const selectedFuture = selected > today;
  const selectedLabel = dayFormat.format(utcDate(selected));

  // Her notes draft follows the day she picked; a new version of the same
  // day arriving by sync does not overwrite what she is typing.
  const [notesFor, setNotesFor] = useState(selected);
  if (notesFor !== selected) {
    setNotesFor(selected);
    setNotesDraft(byDate.get(selected)?.notes ?? "");
  }

  const patch = (patch: Parameters<typeof updateLogForDate>[1]) => {
    void updateLogForDate(selected, patch, clock.now(), today).catch(() => {});
  };
  const chooseFlow = (flow: LogFlow) => {
    if (selectedLog?.flow === flow) void removeFlowForDate(selected, clock.now()).catch(() => {});
    else void setFlowForDate(selected, flow, clock.now(), today).catch(() => {});
  };
  const togglePainLocation = (location: PainLocation) => {
    const current = selectedLog?.painLocations ?? [];
    patch({
      painLocations: current.includes(location)
        ? current.filter((candidate) => candidate !== location)
        : [...current, location],
    });
  };
  const toggleSymptom = (symptomId: string) => {
    const current = selectedLog?.symptomIds ?? [];
    patch({
      symptomIds: current.includes(symptomId)
        ? current.filter((candidate) => candidate !== symptomId)
        : [...current, symptomId],
    });
  };
  const chooseMood = (mood: LogMood) => {
    patch({ mood: selectedLog?.mood === mood ? null : mood });
  };
  const choosePainRelief = (taken: boolean) => {
    patch({ painReliefTaken: selectedLog?.painReliefTaken === taken ? null : taken });
  };
  const saveNotes = () => {
    patch({ notes: notesDraft });
  };
  const addCustomSymptom = () => {
    if (customSymptomNameFrom(newSymptomName) === null) return;
    void createCustomSymptom(newSymptomName, clock.now())
      .then(() => { setNewSymptomName(""); })
      .catch(() => {});
  };
  const saveRename = (id: string) => {
    if (customSymptomNameFrom(renameDraft) === null) return;
    void renameCustomSymptom(id, renameDraft, clock.now())
      .then(() => { setRenamingId(null); })
      .catch(() => {});
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-10">
      <div>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{t("logs.title")}</h1>
        <p className="mt-2 text-ink-700">{t("logs.intro")}</p>
      </div>

      <section aria-label={t("logs.calendarLabel")}>
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => { setMonth((current) => addMonths(current, -1)); }}
            className="rounded-xl border border-ink-700/40 px-3 py-2 font-semibold text-berry-800"
          >
            {t("logs.previousMonth")}
          </button>
          <h2 className="text-xl font-semibold">{monthTitleFormat.format(new Date(Date.UTC(month.year, month.month - 1, 1)))}</h2>
          <button
            type="button"
            onClick={() => { setMonth((current) => addMonths(current, 1)); }}
            className="rounded-xl border border-ink-700/40 px-3 py-2 font-semibold text-berry-800"
          >
            {t("logs.nextMonth")}
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-sm font-semibold text-ink-700" aria-hidden="true">
          {Array.from({ length: 7 }, (_, index) => (
            <span key={index}>{weekdayFormat.format(new Date(MONDAY + index * 86_400_000))}</span>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {Array.from({ length: leadingBlankDays(month) }, (_, index) => (
            <span key={`blank-${index}`} />
          ))}
          {daysOfMonth(month).map((date) => {
            const log = byDate.get(date);
            const dayNumber = Number(date.slice(8));
            const label = log?.flow
              ? t("logs.dayWithFlow", { date: dayFormat.format(utcDate(date)), flow: t(`logs.flows.${log.flow}`) })
              : log
                ? t("logs.dayLogged", { date: dayFormat.format(utcDate(date)) })
                : dayFormat.format(utcDate(date));
            return (
              <button
                key={date}
                type="button"
                aria-label={label}
                aria-pressed={selected === date}
                onClick={() => { setSelected(date); }}
                className={[
                  "aspect-square rounded-xl text-lg",
                  log ? "bg-berry-700 font-semibold text-white" : "bg-white text-ink-700",
                  selected === date ? "ring-2 ring-ink-700" : "",
                  date === today && selected !== date ? "ring-2 ring-berry-700" : "",
                ].filter(Boolean).join(" ")}
              >
                {dayNumber}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label={t("logs.flowForDate", { date: selectedLabel })} className="flex flex-col gap-5">
        <h2 className="text-2xl font-semibold">{selectedLabel}</h2>
        {selectedFuture ? (
          <p className="text-ink-700">{t("logs.notYet")}</p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <div role="group" aria-label={t("logs.flow")} className="flex flex-wrap gap-2">
                {FLOW_LEVELS.map((flow) => (
                  <button
                    key={flow}
                    type="button"
                    aria-pressed={selectedLog?.flow === flow}
                    onClick={() => { chooseFlow(flow); }}
                    className={toggleButtonClass(selectedLog?.flow === flow)}
                  >
                    {t(`logs.flows.${flow}`)}
                  </button>
                ))}
              </div>
              {selectedLog && !selectedLog.flow ? <p className="text-ink-700">{t("logs.noFlowYet")}</p> : null}
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-semibold">{t("logs.painScore")}</h3>
              <div role="group" aria-label={t("logs.painScoreLabel")} className="flex flex-wrap gap-2">
                {PAIN_SCORES.map((score) => (
                  <button
                    key={score}
                    type="button"
                    aria-pressed={selectedLog?.painScore === score}
                    onClick={() => { patch({ painScore: selectedLog?.painScore === score ? null : score }); }}
                    className={toggleButtonClass(selectedLog?.painScore === score)}
                  >
                    {score}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-semibold">{t("logs.painLocations")}</h3>
              <div role="group" aria-label={t("logs.painLocations")} className="flex flex-wrap gap-2">
                {PAIN_LOCATIONS.map((location) => (
                  <button
                    key={location}
                    type="button"
                    aria-pressed={(selectedLog?.painLocations ?? []).includes(location)}
                    onClick={() => { togglePainLocation(location); }}
                    className={toggleButtonClass((selectedLog?.painLocations ?? []).includes(location))}
                  >
                    {t(`logs.painLocationsList.${location}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-semibold">{t("logs.symptoms")}</h3>
              <div role="group" aria-label={t("logs.symptoms")} className="flex flex-wrap gap-2">
                {PRESET_SYMPTOM_IDS.map((symptomId) => (
                  <button
                    key={symptomId}
                    type="button"
                    aria-pressed={(selectedLog?.symptomIds ?? []).includes(symptomId)}
                    onClick={() => { toggleSymptom(symptomId); }}
                    className={toggleButtonClass((selectedLog?.symptomIds ?? []).includes(symptomId))}
                  >
                    {t(`logs.symptomsList.${symptomId}`)}
                  </button>
                ))}
                {(customSymptoms ?? []).map((symptom) => (
                  <button
                    key={symptom.id}
                    type="button"
                    aria-pressed={(selectedLog?.symptomIds ?? []).includes(symptom.id)}
                    onClick={() => { toggleSymptom(symptom.id); }}
                    className={toggleButtonClass((selectedLog?.symptomIds ?? []).includes(symptom.id))}
                  >
                    {symptom.name}
                  </button>
                ))}
              </div>
            </div>

            {matchedRedFlags.length > 0 && <RedFlagGuidance flags={matchedRedFlags} />}

            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-semibold">{t("logs.customSymptoms")}</h3>
              {(customSymptoms ?? []).length === 0 ? (
                <p className="text-ink-700">{t("logs.noCustomSymptomsYet")}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {(customSymptoms ?? []).map((symptom) => (
                    <li key={symptom.id} className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-lg text-ink-700">{symptom.name}</span>
                        <button
                          type="button"
                          onClick={() => { setRenamingId(symptom.id); setRenameDraft(symptom.name); }}
                          className={smallButtonClass}
                        >
                          {t("logs.renameCustomSymptom", { name: symptom.name })}
                        </button>
                        <button
                          type="button"
                          onClick={() => { void removeCustomSymptom(symptom.id, clock.now()).catch(() => {}); }}
                          className={smallButtonClass}
                        >
                          {t("logs.deleteCustomSymptom", { name: symptom.name })}
                        </button>
                      </div>
                      {renamingId === symptom.id ? (
                        <div className="flex flex-wrap gap-2">
                          <label className="sr-only" htmlFor={`rename-${symptom.id}`}>
                            {t("logs.newNameForCustomSymptom", { name: symptom.name })}
                          </label>
                          <input
                            id={`rename-${symptom.id}`}
                            aria-label={t("logs.newNameForCustomSymptom", { name: symptom.name })}
                            value={renameDraft}
                            onChange={(event) => { setRenameDraft(event.target.value); }}
                            className={fieldClass}
                          />
                          <button
                            type="button"
                            onClick={() => { saveRename(symptom.id); }}
                            className={smallButtonClass}
                          >
                            {t("logs.saveCustomSymptomName")}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-col gap-2">
                <label htmlFor="new-custom-symptom" className="font-semibold text-ink-700">
                  {t("logs.customSymptomName")}
                </label>
                <input
                  id="new-custom-symptom"
                  value={newSymptomName}
                  placeholder={t("logs.customSymptomName")}
                  onChange={(event) => { setNewSymptomName(event.target.value); }}
                  className={fieldClass}
                />
                <button
                  type="button"
                  onClick={addCustomSymptom}
                  disabled={customSymptomNameFrom(newSymptomName) === null}
                  className={`${smallButtonClass} self-start disabled:opacity-40`}
                >
                  {t("logs.addCustomSymptom")}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-semibold">{t("logs.mood")}</h3>
              <div role="group" aria-label={t("logs.mood")} className="flex flex-wrap gap-2">
                {MOODS.map((mood) => (
                  <button
                    key={mood}
                    type="button"
                    aria-pressed={selectedLog?.mood === mood}
                    onClick={() => { chooseMood(mood); }}
                    className={toggleButtonClass(selectedLog?.mood === mood)}
                  >
                    {t(`logs.moods.${mood}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-semibold">{t("logs.painRelief")}</h3>
              <div role="group" aria-label={t("logs.painRelief")} className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={selectedLog?.painReliefTaken === true}
                  onClick={() => { choosePainRelief(true); }}
                  className={toggleButtonClass(selectedLog?.painReliefTaken === true)}
                >
                  {t("logs.painReliefYes")}
                </button>
                <button
                  type="button"
                  aria-pressed={selectedLog?.painReliefTaken === false}
                  onClick={() => { choosePainRelief(false); }}
                  className={toggleButtonClass(selectedLog?.painReliefTaken === false)}
                >
                  {t("logs.painReliefNo")}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="log-notes" className="text-xl font-semibold">
                {t("logs.notes")}
              </label>
              <textarea
                id="log-notes"
                value={notesDraft}
                placeholder={t("logs.notesPlaceholder")}
                onChange={(event) => { setNotesDraft(event.target.value); }}
                rows={4}
                maxLength={1000}
                className={fieldClass}
              />
              <button type="button" onClick={saveNotes} className={`${smallButtonClass} self-start`}>
                {t("logs.saveNotes")}
              </button>
            </div>

            {selectedLog ? (
              <button
                type="button"
                onClick={() => { void removeLogForDate(selected, clock.now()).catch(() => {}); }}
                className="text-center font-semibold text-berry-800 underline"
              >
                {t("logs.removeLog")}
              </button>
            ) : (
              <p className="text-ink-700">{t("logs.noLogYet")}</p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
