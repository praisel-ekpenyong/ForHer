import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useProfile, useSignedIn, useUnfinishedAccount } from "../account/account.ts";
import { todayInNigeria, type CalendarDate } from "../account/age.ts";
import { useClock, useDispatch } from "../app/services.tsx";
import { useOfflineReady } from "../app/useOfflineReady.ts";
import { backendConfigured } from "../backend/backend.ts";
import { DOCTOR_NOTE_MAX_DAYS, DOCTOR_NOTE_MIN_DAYS, cycleRules } from "../cycle/rules.ts";
import { LOCALE } from "../i18n/i18n.ts";
import { useLogs } from "../logs/logs.ts";
import { RecentRequests } from "../support-requests/RecentRequests.tsx";

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
});

const windowDateFormat = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function utcDate(date: CalendarDate): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

/** Placeholder home screen for the walking skeleton. */
export function Home() {
  const { t } = useTranslation();
  const clock = useClock();
  const dispatch = useDispatch();
  const offlineReady = useOfflineReady();
  const signedIn = useSignedIn();
  const unfinished = useUnfinishedAccount(signedIn);
  const profile = useProfile(signedIn);
  const logs = useLogs();

  // Her Period Window (issue #6): the pure cycle rules over her Logs on this
  // phone and what she told onboarding. Local Logs alone can drive it; her
  // Profile only adds her stated length and last start. Wait until both have
  // answered before showing anything, so a window doesn't flicker in wrong.
  const cycleInfo = profile?.cycleInfo ?? { lastPeriodStart: null, typicalCycleLength: null };
  const cycleReady =
    logs !== undefined && signedIn !== undefined && (!signedIn || profile !== undefined);
  // Only Logs holding flow are period days (#7): a day's Log may record
  // pain, symptoms or notes with no flow, and must not start a cycle.
  const flowDays = (logs ?? []).filter((log) => log.flow !== null).map((log) => log.date);
  const cycle = cycleReady
    ? cycleRules({
        flowDays,
        typicalCycleLength: cycleInfo.typicalCycleLength,
        lastPeriodStart: cycleInfo.lastPeriodStart,
        today: todayInNigeria(clock.now()),
      })
    : null;
  const hasPeriodStart = flowDays.length > 0 || cycleInfo.lastPeriodStart !== null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-10">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">
        {t("appName")}
      </h1>
      <p className="text-lg text-ink-700">{t("home.today", { date: dayFormat.format(clock.now()) })}</p>
      {cycle && hasPeriodStart && (
        <section aria-label={t("home.window.heading")} className="flex flex-col gap-2">
          <h2 className="font-display text-2xl font-semibold text-berry-800">{t("home.window.heading")}</h2>
          {cycle.irregular ? (
            <p className="text-ink-700">{t("home.window.irregular")}</p>
          ) : cycle.periodWindow ? (
            <p className="text-ink-700">
              {t("home.window.range", {
                start: windowDateFormat.format(utcDate(cycle.periodWindow.start)),
                end: windowDateFormat.format(utcDate(cycle.periodWindow.end)),
              })}
            </p>
          ) : (
            <p className="text-ink-700">{t("home.window.notYet")}</p>
          )}
          {cycle.worthMentioningToDoctor && (
            <p className="text-ink-700">
              {t("home.window.doctorNote", { min: DOCTOR_NOTE_MIN_DAYS, max: DOCTOR_NOTE_MAX_DAYS })}
            </p>
          )}
          {cycle.pastCycles.length > 0 && (
            <>
              <h3 className="font-semibold text-berry-800">{t("home.window.pastHeading")}</h3>
              <ul className="flex flex-col gap-1 text-ink-700">
                {[...cycle.pastCycles].reverse().map((pastCycle) => (
                  <li key={pastCycle.start}>
                    {t("home.window.cycleLength", {
                      date: windowDateFormat.format(utcDate(pastCycle.start)),
                      days: pastCycle.lengthDays,
                    })}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      {/* Her recent Support Requests (issue #12): Home is AppLock-gated, so
          this history never shows in PIN-free Comfort Mode (#61). */}
      {signedIn === true && <RecentRequests />}
      <p className="text-ink-700">{t("home.comingSoon")}</p>
      <p role="status" className="text-sm text-ink-700">
        {offlineReady ? t("home.offlineReady") : t("home.offlinePreparing")}
      </p>
      <Link
        to="/comfort"
        className="mt-auto rounded-2xl border-2 border-berry-700 px-6 py-4 text-center text-lg font-semibold text-berry-800"
      >
        {t("home.comfortMode")}
      </Link>
      <Link to="/comfort/setup" className="text-center font-semibold text-berry-800 underline">
        {t("home.comfortSetup")}
      </Link>
      <Link to="/circle" className="text-center font-semibold text-berry-800 underline">
        {t("home.circle")}
      </Link>
      <Link to="/calendar" className="text-center font-semibold text-berry-800 underline">
        {t("home.calendar")}
      </Link>
      <Link to="/meals" className="text-center font-semibold text-berry-800 underline">
        {t("home.meals")}
      </Link>
      <Link to="/period-prep" className="text-center font-semibold text-berry-800 underline">
        {t("home.periodPrep")}
      </Link>
      <Link to="/plus" className="text-center font-semibold text-berry-800 underline">
        {t("home.plus")}
      </Link>
      {/* Builds without a backend (PR previews) have no accounts, so this stays empty. */}
      {signedIn === true && (
        <Link to={unfinished ? "/finish" : "/account"} className="text-center font-semibold text-berry-800 underline">
          {unfinished ? t("home.finishAccount") : t("home.yourAccount")}
        </Link>
      )}
      {signedIn === false && backendConfigured && (
        <>
          <Link to="/signup" className="rounded-2xl border-2 border-berry-700 px-6 py-3 text-center text-lg font-semibold text-berry-800">
            {t("home.createAccount")}
          </Link>
          <Link to="/signin" className="text-center font-semibold text-berry-800 underline">
            {t("home.signIn")}
          </Link>
        </>
      )}
      <button
        type="button"
        onClick={() => { dispatch.open("tel:112"); }}
        className="rounded-2xl bg-berry-700 px-6 py-4 text-lg font-semibold text-white active:bg-berry-800"
      >
        {t("home.call112")}
      </button>
    </main>
  );
}
