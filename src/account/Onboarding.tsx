import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { useClock } from "../app/services.tsx";
import { recordEvent } from "../events/events.ts";
import { backendConfigured } from "../backend/backend.ts";
import {
  completeSignup,
  deleteUnfinishedAccountAndSignOut,
  loadProfile,
  sendSignInCode,
  signedInOnThisPhone,
  verifySignInCode,
  type Failure,
} from "./account.ts";
import { EARLIEST_BIRTH_DATE, ageCheck, todayInNigeria } from "./age.ts";
import { cycleInfoCheck, TYPICAL_CYCLE_MAX_DAYS, TYPICAL_CYCLE_MIN_DAYS, type CycleInfo } from "./cycleInfo.ts";
import { DISPLAY_NAME_MAX, displayNameFrom } from "./displayName.ts";
import { arriveFromGoogle, googleOffered, leaveForGoogle } from "./google.ts";

type Step = "age" | "under-18" | "consent" | "name" | "period" | "email" | "code" | "already-signed-up" | "resume";

/**
 * Signing up asks her age first, so an emailed code never creates an account
 * for someone under 18. Signing in starts with her email; if she never
 * finished signing up, the same age, consent and name steps follow.
 *
 * On the email step she can continue with Google instead (issue #4). Google
 * creates the account before ForHer can act, even for someone signing in, so
 * an under-18 turned away afterwards has it deleted.
 *
 * She can also arrive already signed in: back from Google ("googleReturn"),
 * or later to finish signing up ("finish"). Both carry on from where the code
 * step would.
 *
 * The period step (issue #5) asks when her last period started and how long
 * her cycle usually is, either of which she can say she is not sure about.
 * Signing up answers it before her email, so Google keeps those answers with
 * the rest (pendingSignup.ts); unfinished sign-ins answer it last, just
 * before her Profile is saved with them.
 */
const STEPS = {
  signUp: ["age", "consent", "name", "period", "email", "code"],
  // Signing in never creates an account (`sendSignInCode`), so the steps
  // after "code" only run for someone whose sign-up didn't finish saving.
  signIn: ["email", "code", "age", "consent", "name", "period"],
} as const satisfies Record<string, readonly Step[]>;

export type OnboardingEntry = keyof typeof STEPS | "googleReturn" | "finish";

const Email = z.email();
const CODE_PATTERN = "[0-9]{6}";

const field = "rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-lg";
const button =
  "rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-50";
const quietButton = "text-center font-semibold text-berry-800 underline";

function formText(event: SubmitEvent<HTMLFormElement>, name: string): string {
  const value = new FormData(event.currentTarget).get(name);
  return typeof value === "string" ? value : "";
}

export function Onboarding(props: { entry: OnboardingEntry }) {
  const { t } = useTranslation();
  const clock = useClock();
  const navigate = useNavigate();
  const newAccount = props.entry === "signUp";
  const arriving = props.entry === "googleReturn" || props.entry === "finish";
  const steps: readonly Step[] = STEPS[newAccount ? "signUp" : "signIn"];
  const [step, setStep] = useState<Step>(arriving ? "resume" : (steps[0] ?? "email"));
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [periodAnswers, setPeriodAnswers] = useState<CycleInfo>({ lastPeriodStart: null, typicalCycleLength: null });
  // What she typed on the period step, kept controlled so her answers are
  // still there if the server sends her back to that step.
  const [lastPeriodStart, setLastPeriodStart] = useState("");
  const [lastPeriodUnknown, setLastPeriodUnknown] = useState(false);
  const [typicalCycleLength, setTypicalCycleLength] = useState("");
  const [cycleLengthUnknown, setCycleLengthUnknown] = useState(false);
  const [email, setEmail] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  const [retryGoogleFrom, setRetryGoogleFrom] = useState<"/signup" | "/signin">("/signin");
  // After signing in, what became of her account when she was turned away.
  const [accountAfterTurnAway, setAccountAfterTurnAway] = useState<"deleted" | "kept" | null>(null);
  // Set once a save of her Profile may have reached the server, even if the
  // answer was lost. A retry that then finds a Profile is that save landing.
  const saveMayHaveLanded = useRef(false);
  const today = todayInNigeria(clock.now());

  const show = (next: Step) => {
    setStep(next);
    setInvalid(false);
    setFailure(null);
  };
  const after = (current: Step): Step | undefined => steps[steps.indexOf(current) + 1];

  /** Runs one server call, showing "One moment…" and any failure. */
  const attempt = async <T extends { ok: true } | { ok: false; failure: Failure }>(
    call: () => Promise<T>,
  ): Promise<T | { ok: false; failure: "offline" }> => {
    setBusy(true);
    setFailure(null);
    try {
      const outcome = await call();
      if (!outcome.ok) setFailure(outcome.failure);
      return outcome;
    } catch {
      setFailure("offline");
      return { ok: false, failure: "offline" };
    } finally {
      setBusy(false);
    }
  };

  /**
   * Nothing she typed is kept. If she signed in first, her account is
   * deleted (it has no Profile yet) and she is signed out.
   */
  const turnAway = async (afterSignIn: boolean) => {
    setDateOfBirth("");
    setDisplayName("");
    setPeriodAnswers({ lastPeriodStart: null, typicalCycleLength: null });
    setLastPeriodStart("");
    setLastPeriodUnknown(false);
    setTypicalCycleLength("");
    setCycleLengthUnknown(false);
    if (afterSignIn) {
      setBusy(true);
      const deleted = await deleteUnfinishedAccountAndSignOut();
      setBusy(false);
      setSignedIn(false);
      setAccountAfterTurnAway(deleted ? "deleted" : "kept");
    }
    show("under-18");
  };

  /** Saves her Profile once she is signed in and every step is done. */
  const finish = async (details: { displayName: string; dateOfBirth: string; cycleInfo?: CycleInfo }) => {
    const saved = await attempt(() => completeSignup(details));
    if (saved.ok) {
      if (saved.created || saveMayHaveLanded.current) {
        // Pilot event (issue #20): onboarding completed, once, here — a
        // retry after a save that may have landed is her first completion,
        // and an already-signed-up retry (below) is not a new one. Best
        // effort: never blocks or breaks finishing sign-up.
        await recordEvent("onboarding-completed", clock.now());
        // Her account is new: offer to add one person she'd call on a bad day.
        await navigate({ to: "/welcome" });
      } else {
        show("already-signed-up");
      }
      return;
    }
    // The server checks her date of birth too. If it disagrees, ask again
    // rather than leave her on a step where she can't change it.
    if (saved.failure === "invalid-date") {
      show("age");
      setInvalid(true);
    } else if (saved.failure === "invalid-period") {
      show("period");
      setInvalid(true);
    } else if (saved.failure === "under-18") {
      await turnAway(true);
    } else {
      saveMayHaveLanded.current = true;
    }
  };

  /** The step after `current`, or saving her Profile when there are no more. */
  const advance = async (
    current: Step,
    details: { displayName: string; dateOfBirth: string; cycleInfo?: CycleInfo } = { displayName, dateOfBirth, cycleInfo: periodAnswers },
  ) => {
    const next = after(current);
    if (next) {
      show(next);
    } else if (signedIn) {
      await finish(details);
    }
  };

  const onAge = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = formText(event, "dateOfBirth");
    const check = ageCheck(typed, today);
    if (check === "invalid") {
      setInvalid(true);
      return;
    }
    if (check === "under-18") {
      void turnAway(signedIn);
      return;
    }
    setDateOfBirth(typed);
    if (signedIn && displayName) {
      // Back here because the server refused her date of birth: everything
      // else is done, so save straight away.
      void finish({ displayName, dateOfBirth: typed, cycleInfo: periodAnswers });
      return;
    }
    void advance("age", { displayName, dateOfBirth: typed, cycleInfo: periodAnswers });
  };

  const onConsent = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void advance("consent");
  };

  const onName = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = displayNameFrom(formText(event, "displayName"));
    if (!name) {
      setInvalid(true);
      return;
    }
    setDisplayName(name);
    void advance("name", { displayName: name, dateOfBirth, cycleInfo: periodAnswers });
  };

  const onPeriod = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const check = cycleInfoCheck(
      { lastPeriodStart, typicalCycleLength, lastPeriodUnknown, cycleLengthUnknown },
      today,
    );
    if (!check.ok) {
      setInvalid(true);
      return;
    }
    setPeriodAnswers(check.info);
    if (signedIn && displayName && dateOfBirth) {
      // Back here because the server refused these answers: everything else
      // is done, so save straight away rather than asking for her email again.
      void finish({ displayName, dateOfBirth, cycleInfo: check.info });
      return;
    }
    void advance("period", { displayName, dateOfBirth, cycleInfo: check.info });
  };

  const onEmail = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = formText(event, "email").trim();
    if (!Email.safeParse(typed).success) {
      setInvalid(true);
      return;
    }
    setEmail(typed);
    if ((await attempt(() => sendSignInCode(typed, { newAccount }))).ok) show("code");
  };

  const onCode = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    // A code works once. If she is already signed in and something after it
    // failed, retry only that.
    if (!signedIn) {
      const code = formText(event, "code").replace(/\s/g, "");
      if (!(await attempt(() => verifySignInCode(email, code))).ok) return;
      setSignedIn(true);
    }
    await finishOrContinue();
  };

  /** Saves her answers if she has given them, otherwise carries on as signing in. */
  const finishOrContinue = async (
    answers: { displayName: string; dateOfBirth: string; cycleInfo?: CycleInfo } = {
      displayName,
      dateOfBirth,
      cycleInfo: periodAnswers,
    },
  ) => {
    if (answers.displayName && answers.dateOfBirth) await finish(answers);
    else await continueSignedIn();
  };

  /** Signed in without signing up on this tab: home if she has a Profile, otherwise the remaining steps. */
  const continueSignedIn = async () => {
    setBusy(true);
    setFailure(null);
    const profile = await loadProfile();
    setBusy(false);
    if (profile) {
      await navigate({ to: "/" });
    } else if (profile === null) {
      show("age");
    } else {
      setFailure("offline");
    }
  };

  const onGoogle = async () => {
    await attempt(() =>
      leaveForGoogle(
        newAccount
          ? {
              dateOfBirth,
              displayName,
              lastPeriodStart: periodAnswers.lastPeriodStart,
              typicalCycleLength: periodAnswers.typicalCycleLength,
            }
          : null,
      ),
    );
  };

  /** Arrived signed in, or back from Google: carry on as after the code step. */
  const onArrive = async () => {
    if (props.entry === "finish") {
      if (!(await signedInOnThisPhone())) {
        await navigate({ to: "/signin" });
        return;
      }
      setSignedIn(true);
      await continueSignedIn();
      return;
    }
    const arrival = await attempt(arriveFromGoogle);
    if (!arrival.ok) {
      if ("signingUp" in arrival && arrival.signingUp) setRetryGoogleFrom("/signup");
      return;
    }
    setSignedIn(true);
    const kept = arrival.answers;
    const answers = {
      dateOfBirth: kept?.dateOfBirth ?? "",
      displayName: kept?.displayName ?? "",
      cycleInfo: {
        lastPeriodStart: kept?.lastPeriodStart ?? null,
        typicalCycleLength: kept?.typicalCycleLength ?? null,
      } satisfies CycleInfo,
    };
    setDateOfBirth(answers.dateOfBirth);
    setDisplayName(answers.displayName);
    setPeriodAnswers(answers.cycleInfo);
    await finishOrContinue(answers);
  };

  // Runs once. A ref, so React running effects twice in development can't
  // save her Profile twice.
  const arrivalHandled = useRef(false);
  useEffect(() => {
    if (!arriving || !backendConfigured || arrivalHandled.current) return;
    arrivalHandled.current = true;
    void onArrive();
  });

  const onResend = async () => {
    setResent(false);
    if ((await attempt(() => sendSignInCode(email, { newAccount }))).ok) setResent(true);
  };

  const title = newAccount ? t("account.signUpTitle") : t("account.signInTitle");

  if (!backendConfigured) {
    return (
      <Screen title={title}>
        <p>{t("account.notAvailable")}</p>
        <Link to="/" className={quietButton}>{t("account.backHome")}</Link>
      </Screen>
    );
  }

  const failureNotice = failure && <p role="alert">{t(`account.failures.${failure}`)}</p>;
  const underAgeBody = {
    notSignedIn: t("account.underAge.body"),
    deleted: t("account.underAge.bodyDeleted"),
    kept: t("account.underAge.bodyKept"),
  };
  const submit = (label: string) => (
    <button type="submit" disabled={busy} className={button}>
      {busy ? t("account.working") : label}
    </button>
  );

  return (
    <Screen title={title}>
      {step === "age" && (
        <form onSubmit={onAge} className="flex flex-col gap-3" noValidate>
          <h2 className="text-2xl font-semibold">{t("account.age.heading")}</h2>
          <p>{t("account.age.why")}</p>
          <label className="flex flex-col gap-1">
            {t("account.age.label")}
            <input name="dateOfBirth" type="date" required min={EARLIEST_BIRTH_DATE} max={today} autoComplete="bday" aria-invalid={invalid} className={field} />
          </label>
          {invalid && <p role="alert">{t("account.age.invalid")}</p>}
          {failureNotice}
          {submit(t("account.continue"))}
        </form>
      )}

      {step === "under-18" && (
        <section aria-labelledby="under-18" className="flex flex-col gap-3">
          <h2 id="under-18" className="text-2xl font-semibold">{t("account.underAge.heading")}</h2>
          {/* After signing in, the server had her account: say what became of it. */}
          <p>{underAgeBody[accountAfterTurnAway ?? "notSignedIn"]}</p>
          <p>{t("account.underAge.help")}</p>
          <Link to="/" className={quietButton}>{t("account.backHome")}</Link>
        </section>
      )}

      {step === "consent" && <ConsentStep onSubmit={onConsent} busy={busy} failureNotice={failureNotice} />}

      {step === "name" && (
        <form onSubmit={onName} className="flex flex-col gap-3" noValidate>
          <h2 className="text-2xl font-semibold">{t("account.name.heading")}</h2>
          <p>{t("account.name.why")}</p>
          <label className="flex flex-col gap-1">
            {t("account.name.label")}
            <input name="displayName" required maxLength={DISPLAY_NAME_MAX} defaultValue={displayName} autoComplete="nickname" aria-invalid={invalid} className={field} />
          </label>
          {invalid && <p role="alert">{t("account.name.invalid", { max: DISPLAY_NAME_MAX })}</p>}
          {failureNotice}
          {submit(t("account.continue"))}
        </form>
      )}

      {step === "period" && (
        <form onSubmit={onPeriod} className="flex flex-col gap-3" noValidate>
          <h2 className="text-2xl font-semibold">{t("account.period.heading")}</h2>
          <p>{t("account.period.why")}</p>
          <label className="flex flex-col gap-1">
            {t("account.period.lastStartLabel")}
            <input
              type="date"
              value={lastPeriodStart}
              disabled={lastPeriodUnknown}
              max={today}
              onChange={(event) => { setLastPeriodStart(event.target.value); }}
              aria-invalid={invalid}
              className={field}
            />
          </label>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={lastPeriodUnknown}
              onChange={(event) => { setLastPeriodUnknown(event.target.checked); }}
              className="mt-1 size-5"
            />
            <span>{t("account.period.lastStartNotSure")}</span>
          </label>
          <label className="flex flex-col gap-1">
            {t("account.period.cycleLengthLabel")}
            <input
              type="number"
              inputMode="numeric"
              min={TYPICAL_CYCLE_MIN_DAYS}
              max={TYPICAL_CYCLE_MAX_DAYS}
              value={typicalCycleLength}
              disabled={cycleLengthUnknown}
              onChange={(event) => { setTypicalCycleLength(event.target.value); }}
              aria-invalid={invalid}
              className={field}
            />
          </label>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={cycleLengthUnknown}
              onChange={(event) => { setCycleLengthUnknown(event.target.checked); }}
              className="mt-1 size-5"
            />
            <span>{t("account.period.cycleLengthNotSure")}</span>
          </label>
          {invalid && <p role="alert">{t("account.period.invalid")}</p>}
          {failureNotice}
          {submit(t("account.continue"))}
        </form>
      )}

      {step === "email" && (
        <form onSubmit={(event) => { void onEmail(event); }} className="flex flex-col gap-3" noValidate>
          <h2 className="text-2xl font-semibold">{t("account.email.heading")}</h2>
          <p>{t("account.email.why")}</p>
          <label className="flex flex-col gap-1">
            {t("account.email.label")}
            <input name="email" type="email" required defaultValue={email} autoComplete="email" inputMode="email" aria-invalid={invalid} className={field} />
          </label>
          {invalid && <p role="alert">{t("account.email.invalid")}</p>}
          {failureNotice}
          {submit(t("account.email.send"))}
          {googleOffered && (
            <>
              <p className="text-center">{t("account.google.or")}</p>
              <button type="button" disabled={busy} onClick={() => { void onGoogle(); }} className={quietButton}>
                {t("account.google.continue")}
              </button>
            </>
          )}
        </form>
      )}

      {step === "resume" && (
        <section aria-labelledby="resume" className="flex flex-col gap-3">
          <h2 id="resume" className="text-2xl font-semibold">{t("account.resuming")}</h2>
          {busy && <p role="status">{t("account.working")}</p>}
          {failureNotice}
          {failure === "google-cancelled" && (
            <Link to={retryGoogleFrom} className={quietButton}>{t("account.retry")}</Link>
          )}
          {failure && failure !== "google-cancelled" && (
            // Signed in: retry only what failed. Not yet: the address still
            // holds Google's answer, so load it again.
            <button type="button" onClick={() => { if (signedIn) void finishOrContinue(); else window.location.reload(); }} className={quietButton}>
              {t("account.retry")}
            </button>
          )}
        </section>
      )}

      {step === "code" && signedIn && (
        <form onSubmit={(event) => { void onCode(event); }} className="flex flex-col gap-3">
          <h2 className="text-2xl font-semibold">{t("account.code.signedInHeading")}</h2>
          {failureNotice}
          {submit(t("account.retry"))}
        </form>
      )}

      {step === "code" && !signedIn && (
        <form onSubmit={(event) => { void onCode(event); }} className="flex flex-col gap-3">
          <h2 className="text-2xl font-semibold">{t("account.code.heading")}</h2>
          {/* Signing in reads the same whether or not the email has an account. */}
          <p>{newAccount ? t("account.code.why", { email }) : t("account.code.whySignIn", { email })}</p>
          <label className="flex flex-col gap-1">
            {t("account.code.label")}
            <input name="code" required inputMode="numeric" pattern={CODE_PATTERN} maxLength={6} autoComplete="one-time-code" className={`${field} tracking-widest`} />
          </label>
          {failureNotice}
          {resent && <p role="status">{newAccount ? t("account.code.resent") : t("account.code.resentSignIn")}</p>}
          {submit(t("account.code.verify"))}
          <button type="button" disabled={busy} onClick={() => { void onResend(); }} className={quietButton}>
            {t("account.code.resend")}
          </button>
          <button type="button" disabled={busy} onClick={() => { show("email"); }} className={quietButton}>
            {t("account.code.changeEmail")}
          </button>
        </form>
      )}

      {step === "already-signed-up" && (
        <section aria-labelledby="already-signed-up" className="flex flex-col gap-3">
          <h2 id="already-signed-up" className="text-2xl font-semibold">{t("account.alreadySignedUp.heading")}</h2>
          <p>{t("account.alreadySignedUp.body")}</p>
          <Link to="/" className={button + " text-center"}>{t("account.alreadySignedUp.continue")}</Link>
        </section>
      )}
    </Screen>
  );
}

const CONSENT_POINTS = ["what", "why", "where", "who", "never", "rights"] as const;

/** Plain-language consent, given explicitly: the box starts unticked (spec, story 6). */
function ConsentStep(props: {
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  busy: boolean;
  failureNotice: ReactNode;
}) {
  const { t } = useTranslation();
  const [agreed, setAgreed] = useState(false);
  return (
    <form onSubmit={props.onSubmit} className="flex flex-col gap-3">
      <h2 className="text-2xl font-semibold">{t("account.consent.heading")}</h2>
      <p>{t("account.consent.intro")}</p>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        {CONSENT_POINTS.map((point) => <li key={point}>{t(`account.consent.${point}`)}</li>)}
      </ul>
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={agreed} onChange={(event) => { setAgreed(event.target.checked); }} className="mt-1 size-5" />
        <span>{t("account.consent.agree")}</span>
      </label>
      {props.failureNotice}
      <button type="submit" disabled={!agreed || props.busy} className={button}>
        {props.busy ? t("account.working") : t("account.consent.continue")}
      </button>
    </form>
  );
}

function Screen(props: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{props.title}</h1>
      {props.children}
    </main>
  );
}
