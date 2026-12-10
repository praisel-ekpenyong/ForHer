import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { todayInNigeria } from "../account/age.ts";
import { useClock } from "../app/services.tsx";
import { shipped } from "../content/content.ts";
import { LOCALE } from "../i18n/i18n.ts";
import { addMonths, daysOfMonth, leadingBlankDays, monthOf } from "./calendar.ts";
import { matchingRedFlags } from "./redFlagGuidance.ts";
import { RedFlagGuidance } from "./RedFlagGuidance.tsx";
import { ArrowLeftIcon } from "../ui/icons.tsx";
import { Screen, topLink } from "../ui/Screen.tsx";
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

const chipGroup = "flex flex-wrap gap-2";
const groupBlock = "flex flex-col gap-3 border-t border-line pt-5";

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

  const chip = (pressed: boolean) => ({ "aria-pressed": pressed, className: "chip" });

  return (
    <Screen
      title={t("logs.title")}
      intro={t("logs.intro")}
      back={<Link to="/" className={topLink}><ArrowLeftIcon className="size-[1.125rem]" />{t("account.backHome")}</Link>}
    >
      <section aria-label={t("logs.calendarLabel")} className="panel px-3 pb-4 pt-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label={t("logs.previousMonth")}
            onClick={() => { setMonth((current) => addMonths(current, -1)); }}
            className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-canvas"
          >
            <ArrowLeftIcon />
          </button>
          <h2 className="h-sub">{monthTitleFormat.format(new Date(Date.UTC(month.year, month.month - 1, 1)))}</h2>
          <button
            type="button"
            aria-label={t("logs.nextMonth")}
            onClick={() => { setMonth((current) => addMonths(current, 1)); }}
            className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-canvas"
          >
            <ArrowLeftIcon className="size-5 rotate-180" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[0.8125rem] font-medium text-ink-faint" aria-hidden="true">
          {Array.from({ length: 7 }, (_, index) => (
            <span key={index}>{weekdayFormat.format(new Date(MONDAY + index * 86_400_000))}</span>
          ))}
        </div>
        <div className="mt-1.5 grid grid-cols-7 gap-1">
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
                  "relative mx-auto grid aspect-square w-full max-w-11 place-items-center rounded-full text-base tabular transition-colors",
                  log?.flow
                    ? "bg-plum-800 font-semibold text-white"
                    : log
                      ? "bg-plum-100 font-semibold text-plum-900 after:absolute after:bottom-[0.3rem] after:size-1 after:rounded-full after:bg-plum-700"
                      : date > today
                        ? "text-ink-faint"
                        : "text-ink hover:bg-canvas",
                  selected === date ? "ring-[2.5px] ring-ink ring-offset-2 ring-offset-surface" : "",
                  date === today && selected !== date ? "ring-2 ring-plum-600" : "",
                ].filter(Boolean).join(" ")}
              >
                {dayNumber}
              </button>
            );
          })}
        </div>
        <div aria-hidden="true" className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-[0.8125rem] text-ink-soft">
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-plum-800" />{t("logs.legendFlow")}</span>
          <span className="flex items-center gap-1.5"><span className="relative grid size-3.5 place-items-center rounded-full bg-plum-100"><span className="size-1 rounded-full bg-plum-700" /></span>{t("logs.legendLogged")}</span>
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-full ring-2 ring-plum-600" />{t("logs.legendToday")}</span>
        </div>
      </section>

      <section aria-label={t("logs.flowForDate", { date: selectedLabel })} className="panel flex flex-col gap-5">
        <h2 className="h-section">{selectedLabel}</h2>
        {selectedFuture ? (
          <p className="text-muted">{t("logs.notYet")}</p>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <h3 className="h-sub">{t("logs.flow")}</h3>
              <div role="group" aria-label={t("logs.flow")} className={chipGroup}>
                {FLOW_LEVELS.map((flow) => (
                  <button key={flow} type="button" {...chip(selectedLog?.flow === flow)} onClick={() => { chooseFlow(flow); }}>
                    {t(`logs.flows.${flow}`)}
                  </button>
                ))}
              </div>
              {selectedLog && !selectedLog.flow ? <p className="text-[0.9375rem] text-muted">{t("logs.noFlowYet")}</p> : null}
            </div>

            <div className={groupBlock}>
              <h3 className="h-sub">{t("logs.painScore")}</h3>
              <div role="group" aria-label={t("logs.painScoreLabel")} className="grid grid-cols-6 gap-2">
                {PAIN_SCORES.map((score) => (
                  <button
                    key={score}
                    type="button"
                    {...chip(selectedLog?.painScore === score)}
                    className="chip tabular px-0"
                    onClick={() => { patch({ painScore: selectedLog?.painScore === score ? null : score }); }}
                  >
                    {score}
                  </button>
                ))}
              </div>
            </div>

            <div className={groupBlock}>
              <h3 className="h-sub">{t("logs.painLocations")}</h3>
              <div role="group" aria-label={t("logs.painLocations")} className={chipGroup}>
                {PAIN_LOCATIONS.map((location) => (
                  <button
                    key={location}
                    type="button"
                    {...chip((selectedLog?.painLocations ?? []).includes(location))}
                    onClick={() => { togglePainLocation(location); }}
                  >
                    {t(`logs.painLocationsList.${location}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className={groupBlock}>
              <h3 className="h-sub">{t("logs.symptoms")}</h3>
              <div role="group" aria-label={t("logs.symptoms")} className={chipGroup}>
                {PRESET_SYMPTOM_IDS.map((symptomId) => (
                  <button
                    key={symptomId}
                    type="button"
                    {...chip((selectedLog?.symptomIds ?? []).includes(symptomId))}
                    onClick={() => { toggleSymptom(symptomId); }}
                  >
                    {t(`logs.symptomsList.${symptomId}`)}
                  </button>
                ))}
                {(customSymptoms ?? []).map((symptom) => (
                  <button
                    key={symptom.id}
                    type="button"
                    {...chip((selectedLog?.symptomIds ?? []).includes(symptom.id))}
                    onClick={() => { toggleSymptom(symptom.id); }}
                  >
                    {symptom.name}
                  </button>
                ))}
              </div>
            </div>

            {matchedRedFlags.length > 0 && <RedFlagGuidance flags={matchedRedFlags} />}

            <div className={groupBlock}>
              <h3 className="h-sub">{t("logs.customSymptoms")}</h3>
              {(customSymptoms ?? []).length === 0 ? (
                <p className="text-[0.9375rem] text-muted">{t("logs.noCustomSymptomsYet")}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-line">
                  {(customSymptoms ?? []).map((symptom) => (
                    <li key={symptom.id} className="flex flex-col gap-2 py-3 first:pt-0">
                      <span className="font-medium">{symptom.name}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => { setRenamingId(symptom.id); setRenameDraft(symptom.name); }}
                          className="btn-small"
                        >
                          {t("logs.renameCustomSymptom", { name: symptom.name })}
                        </button>
                        <button
                          type="button"
                          onClick={() => { void removeCustomSymptom(symptom.id, clock.now()).catch(() => {}); }}
                          className="btn-small"
                        >
                          {t("logs.deleteCustomSymptom", { name: symptom.name })}
                        </button>
                      </div>
                      {renamingId === symptom.id ? (
                        <div className="flex flex-col gap-2">
                          <label className="sr-only" htmlFor={`rename-${symptom.id}`}>
                            {t("logs.newNameForCustomSymptom", { name: symptom.name })}
                          </label>
                          <input
                            id={`rename-${symptom.id}`}
                            aria-label={t("logs.newNameForCustomSymptom", { name: symptom.name })}
                            value={renameDraft}
                            onChange={(event) => { setRenameDraft(event.target.value); }}
                            className="field"
                          />
                          <button
                            type="button"
                            onClick={() => { saveRename(symptom.id); }}
                            className="btn-small self-start"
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
                <label htmlFor="new-custom-symptom" className="font-medium">
                  {t("logs.customSymptomName")}
                </label>
                <div className="flex gap-2">
                  <input
                    id="new-custom-symptom"
                    value={newSymptomName}
                    placeholder={t("logs.customSymptomName")}
                    onChange={(event) => { setNewSymptomName(event.target.value); }}
                    className="field min-w-0 flex-1"
                  />
                  <button
                    type="button"
                    onClick={addCustomSymptom}
                    disabled={customSymptomNameFrom(newSymptomName) === null}
                    className="btn btn-secondary shrink-0 px-4"
                  >
                    {t("logs.addCustomSymptom")}
                  </button>
                </div>
              </div>
            </div>

            <div className={groupBlock}>
              <h3 className="h-sub">{t("logs.mood")}</h3>
              <div role="group" aria-label={t("logs.mood")} className={chipGroup}>
                {MOODS.map((mood) => (
                  <button key={mood} type="button" {...chip(selectedLog?.mood === mood)} onClick={() => { chooseMood(mood); }}>
                    {t(`logs.moods.${mood}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className={groupBlock}>
              <h3 className="h-sub">{t("logs.painRelief")}</h3>
              <div role="group" aria-label={t("logs.painRelief")} className={chipGroup}>
                <button type="button" {...chip(selectedLog?.painReliefTaken === true)} onClick={() => { choosePainRelief(true); }}>
                  {t("logs.painReliefYes")}
                </button>
                <button type="button" {...chip(selectedLog?.painReliefTaken === false)} onClick={() => { choosePainRelief(false); }}>
                  {t("logs.painReliefNo")}
                </button>
              </div>
            </div>

            <div className={groupBlock}>
              <label htmlFor="log-notes" className="h-sub">
                {t("logs.notes")}
              </label>
              <textarea
                id="log-notes"
                value={notesDraft}
                placeholder={t("logs.notesPlaceholder")}
                onChange={(event) => { setNotesDraft(event.target.value); }}
                rows={4}
                maxLength={1000}
                className="field"
              />
              <button type="button" onClick={saveNotes} className="btn-small self-start">
                {t("logs.saveNotes")}
              </button>
            </div>

            <div className="border-t border-line pt-4">
              {selectedLog ? (
                <button
                  type="button"
                  onClick={() => { void removeLogForDate(selected, clock.now()).catch(() => {}); }}
                  className="link-quiet w-full text-crimson-700"
                >
                  {t("logs.removeLog")}
                </button>
              ) : (
                <p className="text-center text-[0.9375rem] text-muted">{t("logs.noLogYet")}</p>
              )}
            </div>
          </>
        )}
      </section>
    </Screen>
  );
}
