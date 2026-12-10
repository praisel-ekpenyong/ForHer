import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { todayInNigeria } from "../account/age.ts";
import { useClock } from "../app/services.tsx";
import { LOCALE } from "../i18n/i18n.ts";
import { addMonths, daysOfMonth, leadingBlankDays, monthOf } from "./calendar.ts";
import { FLOW_LEVELS, removeFlowForDate, setFlowForDate, useLogs, type LogFlow } from "./logs.ts";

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

function utcDate(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

/**
 * Her period days on a calendar (issue #5). Each day holds at most one Log:
 * tapping a day she has logged lets her change its flow (light to very
 * heavy) or remove it; tapping an unlogged day logs it. Today and past days
 * can be logged; a day that has not happened yet cannot. Everything is
 * written on this phone first and syncs in the background (src/sync).
 */
export function PeriodCalendar() {
  const { t } = useTranslation();
  const clock = useClock();
  const today = todayInNigeria(clock.now());
  const logs = useLogs();
  const [month, setMonth] = useState(() => monthOf(today));
  const [selected, setSelected] = useState(today);

  const byDate = useMemo(
    () => new Map((logs ?? []).map((log) => [log.date, log])),
    [logs],
  );
  const selectedLog = byDate.get(selected);
  const selectedFuture = selected > today;
  const selectedLabel = dayFormat.format(utcDate(selected));

  const chooseFlow = (flow: LogFlow) => {
    void setFlowForDate(selected, flow, clock.now(), today);
  };
  const removeFlow = () => {
    void removeFlowForDate(selected, clock.now());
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
            const label = log
              ? t("logs.dayWithFlow", { date: dayFormat.format(utcDate(date)), flow: t(`logs.flows.${log.flow}`) })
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

      <section aria-label={t("logs.flowForDate", { date: selectedLabel })} className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold">{selectedLabel}</h2>
        {selectedFuture ? (
          <p className="text-ink-700">{t("logs.notYet")}</p>
        ) : (
          <>
            <div role="group" aria-label={t("logs.flow")} className="flex flex-wrap gap-2">
              {FLOW_LEVELS.map((flow) => (
                <button
                  key={flow}
                  type="button"
                  aria-pressed={selectedLog?.flow === flow}
                  onClick={() => { chooseFlow(flow); }}
                  className={[
                    "rounded-2xl px-4 py-3 text-lg font-semibold",
                    selectedLog?.flow === flow
                      ? "bg-berry-700 text-white active:bg-berry-800"
                      : "border-2 border-berry-700 text-berry-800",
                  ].join(" ")}
                >
                  {t(`logs.flows.${flow}`)}
                </button>
              ))}
            </div>
            {selectedLog ? (
              <button type="button" onClick={removeFlow} className="text-center font-semibold text-berry-800 underline">
                {t("logs.removeFlow")}
              </button>
            ) : (
              <p className="text-ink-700">{t("logs.noFlowYet")}</p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
