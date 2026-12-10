import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useProfile, useSignedIn, useUnfinishedAccount } from "../account/account.ts";
import { todayInNigeria, type CalendarDate } from "../account/age.ts";
import { useClock, useDispatch } from "../app/services.tsx";
import { useOfflineReady } from "../app/useOfflineReady.ts";
import { backendConfigured } from "../backend/backend.ts";
import { DOCTOR_NOTE_MAX_DAYS, DOCTOR_NOTE_MIN_DAYS, cycleRules, type CycleRulesOutput } from "../cycle/rules.ts";
import { LOCALE } from "../i18n/i18n.ts";
import { useLogs } from "../logs/logs.ts";
import { RecentRequests } from "../support-requests/RecentRequests.tsx";
import {
  BasketIcon,
  BowlIcon,
  CalendarIcon,
  CircleIcon,
  ArrowLeftIcon,
  ChevronRightIcon,
  OfflineReadyIcon,
  PersonIcon,
  PhoneIcon,
  SlidersIcon,
  StarIcon,
} from "../ui/icons.tsx";
import { topLink } from "../ui/Screen.tsx";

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

const stripWeekday = new Intl.DateTimeFormat(LOCALE, { weekday: "narrow", timeZone: "UTC" });
const stripMonth = new Intl.DateTimeFormat(LOCALE, { month: "short", timeZone: "UTC" });

const DAY_MS = 86_400_000;
/** Longest Period Window drawn as a strip of days; wider ones keep only the sentence. */
const STRIP_MAX_DAYS = 13;

function utcDate(date: CalendarDate): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

/**
 * Home: the day and ForHer, then Comfort Mode, the one thing she must always
 * find first. Below: 112, her Period Window, her recent requests, and the
 * places she sets up when she feels well.
 */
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
    <div className="flex min-h-dvh flex-col">
      <header className="pt-[max(env(safe-area-inset-top),0.75rem)]">
        <div className="mx-auto w-full max-w-lg px-5">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p className="text-[0.9375rem] font-medium text-ink-soft">
              {t("home.today", { date: dayFormat.format(clock.now()) })}
            </p>
            {/* Builds without a backend (PR previews) have no accounts, so this stays empty. */}
            {signedIn === true && (
              <Link to={unfinished ? "/finish" : "/account"} className={`${topLink} shrink-0`}>
                <PersonIcon className="size-[1.125rem] shrink-0" />
                {unfinished ? t("home.finishAccount") : t("home.yourAccount")}
              </Link>
            )}
          </div>

          <h1 className="mt-8 font-display text-[3.25rem] leading-none tracking-[-0.025em] text-ink">
            {t("appName")}
          </h1>
          <p className="mt-3 text-lg text-ink-soft">{t("home.tagline")}</p>

          {/* Comfort Mode: the one thing she must always find first. */}
          <Link
            to="/comfort"
            viewTransition
            aria-label={t("home.comfortMode")}
            className="comfort-card mt-8 [view-transition-name:comfort-door]"
          >
            <Crescent />
            <span className="flex items-end justify-between gap-4">
              <span className="flex min-w-0 flex-col">
                <span className="font-display text-[1.875rem] leading-tight tracking-[-0.01em]">
                  {t("home.comfortMode")}
                </span>
                <span className="mt-1 max-w-[26ch] text-plum-100">{t("home.comfortModeHint")}</span>
              </span>
              <ArrowLeftIcon className="mb-1 size-6 shrink-0 rotate-180" />
            </span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-7 px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-5">
        <button
          type="button"
          onClick={() => { dispatch.open("tel:112"); }}
          className="btn btn-danger-outline btn-block"
        >
          <PhoneIcon />
          {t("home.call112")}
        </button>

        {cycle && hasPeriodStart && <PeriodWindow cycle={cycle} />}

        {/* Her recent Support Requests (issue #12): Home is AppLock-gated, so
            this history never shows in PIN-free Comfort Mode (#61). */}
        {signedIn === true && <RecentRequests />}

        <section aria-labelledby="when-well" className="flex flex-col gap-1">
          <h2 id="when-well" className="h-section">{t("home.whenWell")}</h2>
          <ul className="row-list">
            <Row to="/calendar" label={t("home.calendar")} hint={t("home.hints.calendar")} icon={<CalendarIcon />} />
            <Row to="/circle" label={t("home.circle")} hint={t("home.hints.circle")} icon={<CircleIcon />} />
            <Row to="/meals" label={t("home.meals")} hint={t("home.hints.meals")} icon={<BowlIcon />} />
            <Row to="/period-prep" label={t("home.periodPrep")} hint={t("home.hints.periodPrep")} icon={<BasketIcon />} />
            <Row to="/comfort/setup" label={t("home.comfortSetup")} hint={t("home.hints.comfortSetup")} icon={<SlidersIcon />} />
            <Row to="/plus" label={t("home.plus")} hint={t("home.hints.plus")} icon={<StarIcon />} />
          </ul>
        </section>

        {signedIn === false && backendConfigured && (
          <section aria-labelledby="home-account" className="panel flex flex-col gap-3">
            <h2 id="home-account" className="h-section">{t("home.accountHeading")}</h2>
            <p className="text-muted">{t("home.accountWhy")}</p>
            <Link to="/signup" className="btn btn-primary btn-block mt-1">
              {t("home.createAccount")}
            </Link>
            <Link to="/signin" className="link-quiet">
              {t("home.signIn")}
            </Link>
          </section>
        )}

        <p role="status" className="flex items-center justify-center gap-2 text-sm text-ink-soft">
          {offlineReady && <OfflineReadyIcon className="size-4 shrink-0 text-sage-600" />}
          {offlineReady ? t("home.offlineReady") : t("home.offlinePreparing")}
        </p>
      </main>
    </div>
  );
}

/** A place to set up when she feels well: one ruled row with its icon, name and what it holds. */
function Row(props: { to: "/calendar" | "/circle" | "/meals" | "/period-prep" | "/comfort/setup" | "/plus"; label: string; hint: string; icon: ReactNode }) {
  return (
    <li>
      <Link to={props.to} aria-label={props.label} className="row-link">
        <span className="shrink-0 text-ink-soft">{props.icon}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="row-label font-semibold leading-snug">{props.label}</span>
          <span className="text-[0.9375rem] leading-snug text-ink-soft">{props.hint}</span>
        </span>
        <ChevronRightIcon className="size-5 shrink-0 text-ink-soft" />
      </Link>
    </li>
  );
}

/** The crescent from ForHer's icon: night, rest, the quiet hour. */
function Crescent() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className="size-8 text-plum-200">
      <path
        fill="currentColor"
        d="M20.5 4.6A12.5 12.5 0 1 0 27.4 22 10.6 10.6 0 0 1 20.5 4.6Z"
      />
    </svg>
  );
}

/** Her Period Window as words, with the days drawn as a strip when the range is short enough to draw. */
function PeriodWindow(props: { cycle: CycleRulesOutput }) {
  const { t } = useTranslation();
  const { cycle } = props;
  return (
    <section aria-label={t("home.window.heading")} className="panel flex flex-col gap-4">
      <h2 className="h-section">{t("home.window.heading")}</h2>
      {cycle.irregular ? (
        <p>{t("home.window.irregular")}</p>
      ) : cycle.periodWindow ? (
        <>
          <WindowStrip start={cycle.periodWindow.start} end={cycle.periodWindow.end} />
          <p>
            {t("home.window.range", {
              start: windowDateFormat.format(utcDate(cycle.periodWindow.start)),
              end: windowDateFormat.format(utcDate(cycle.periodWindow.end)),
            })}
          </p>
        </>
      ) : (
        <p>{t("home.window.notYet")}</p>
      )}
      {cycle.worthMentioningToDoctor && (
        <p className="rounded-[0.875rem] border border-plum-200 bg-plum-50 px-4 py-3 text-[0.9375rem] text-plum-900">
          {t("home.window.doctorNote", { min: DOCTOR_NOTE_MIN_DAYS, max: DOCTOR_NOTE_MAX_DAYS })}
        </p>
      )}
      {cycle.pastCycles.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <h3 className="h-sub">{t("home.window.pastHeading")}</h3>
          <ul className="flex flex-col gap-2.5">
            {[...cycle.pastCycles].reverse().map((pastCycle) => (
              <li key={pastCycle.start} className="flex flex-col gap-1.5">
                <span className="tabular text-[0.9375rem]">
                  {t("home.window.cycleLength", {
                    date: windowDateFormat.format(utcDate(pastCycle.start)),
                    days: pastCycle.lengthDays,
                  })}
                </span>
                {/* Length drawn against a 45-day scale. */}
                <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-plum-100">
                  <span
                    className="block h-full rounded-full bg-plum-600"
                    style={{ width: `${Math.min(100, (pastCycle.lengthDays / 45) * 100).toFixed(1)}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The window's days, with one quiet day either side, as a row of stamped dates. */
function WindowStrip(props: { start: CalendarDate; end: CalendarDate }) {
  const start = utcDate(props.start).getTime();
  const end = utcDate(props.end).getTime();
  const length = Math.round((end - start) / DAY_MS) + 1;
  if (length < 1 || length > STRIP_MAX_DAYS) return null;
  const days = Array.from({ length: length + 2 }, (_, index) => new Date(start + (index - 1) * DAY_MS));
  return (
    <div aria-hidden="true" className="flex flex-col gap-2">
      <span className="text-sm font-medium text-ink-soft">{stripMonth.format(new Date(start))}</span>
      <div className="flex gap-1">
        {days.map((day, index) => {
          const inside = index > 0 && index <= length;
          return (
            <span
              key={day.getTime()}
              className={[
                "flex min-w-0 flex-1 flex-col items-center rounded-[0.625rem] py-1.5",
                inside ? "bg-plum-800 text-white" : "text-ink-faint",
              ].join(" ")}
            >
              <span className={`text-xs font-medium ${inside ? "text-plum-100" : ""}`}>{stripWeekday.format(day)}</span>
              <span className="tabular text-[0.9375rem] font-semibold">{day.getUTCDate()}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
