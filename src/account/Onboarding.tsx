import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { useClock } from "../app/services.tsx";
import { backendConfigured } from "../backend/backend.ts";
import {
  completeSignup,
  loadProfile,
  sendSignInCode,
  signOut,
  verifySignInCode,
  type Failure,
  type Outcome,
} from "./account.ts";
import { ageCheck, todayInNigeria } from "./age.ts";
import { DISPLAY_NAME_MAX, displayNameFrom } from "./displayName.ts";

type Step = "age" | "under-18" | "consent" | "name" | "email" | "code";

/**
 * Signing up asks her age first, so nothing about someone under 18 ever
 * leaves the phone. Signing in starts with her email; if she never finished
 * signing up, the same age, consent and name steps follow.
 */
const STEPS = {
  signUp: ["age", "consent", "name", "email", "code"],
  // Signing in never creates an account (`sendSignInCode`), so the steps
  // after "code" only run for someone whose sign-up didn't finish saving.
  signIn: ["email", "code", "age", "consent", "name"],
} as const satisfies Record<string, readonly Step[]>;

export type OnboardingMode = keyof typeof STEPS;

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

export function Onboarding(props: { mode: OnboardingMode }) {
  const { t } = useTranslation();
  const clock = useClock();
  const navigate = useNavigate();
  const steps: readonly Step[] = STEPS[props.mode];
  const newAccount = props.mode === "signUp";
  const [step, setStep] = useState<Step>(steps[0] ?? "email");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  const [turnedAwayAfterSignIn, setTurnedAwayAfterSignIn] = useState(false);
  const today = todayInNigeria(clock.now());

  const show = (next: Step) => {
    setStep(next);
    setInvalid(false);
    setFailure(null);
  };
  const after = (current: Step): Step | undefined => steps[steps.indexOf(current) + 1];

  /** Runs one server call, showing "One moment…" and any failure. */
  const attempt = async (call: () => Promise<Outcome>): Promise<boolean> => {
    setBusy(true);
    setFailure(null);
    try {
      const outcome = await call();
      if (!outcome.ok) setFailure(outcome.failure);
      return outcome.ok;
    } catch {
      setFailure("offline");
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Saves her Profile once she is signed in and every step is done. */
  const finish = async (details: { displayName: string; dateOfBirth: string }) => {
    if (await attempt(() => completeSignup(details))) {
      await navigate({ to: "/" });
    }
  };

  /** The step after `current`, or saving her Profile when there are no more. */
  const advance = async (current: Step, details = { displayName, dateOfBirth }) => {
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
      // Nothing she typed is kept. If she signed in first, sign her out too.
      setDateOfBirth("");
      if (signedIn) {
        void signOut();
        setTurnedAwayAfterSignIn(true);
      }
      show("under-18");
      return;
    }
    setDateOfBirth(typed);
    void advance("age", { displayName, dateOfBirth: typed });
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
    void advance("name", { displayName: name, dateOfBirth });
  };

  const onEmail = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = formText(event, "email").trim();
    if (!Email.safeParse(typed).success) {
      setInvalid(true);
      return;
    }
    setEmail(typed);
    if (await attempt(() => sendSignInCode(typed, { newAccount }))) show("code");
  };

  const onCode = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = formText(event, "code").replace(/\s/g, "");
    if (!(await attempt(() => verifySignInCode(email, code)))) return;
    setSignedIn(true);

    if (props.mode === "signUp") {
      await finish({ displayName, dateOfBirth });
      return;
    }
    const profile = await loadProfile();
    if (profile) {
      await navigate({ to: "/" });
    } else if (profile === null) {
      show("age");
    } else {
      setFailure("offline");
    }
  };

  const onResend = async () => {
    setResent(false);
    if (await attempt(() => sendSignInCode(email, { newAccount }))) setResent(true);
  };

  const title = props.mode === "signUp" ? t("account.signUpTitle") : t("account.signInTitle");

  if (!backendConfigured) {
    return (
      <Screen title={title}>
        <p>{t("account.notAvailable")}</p>
        <Link to="/" className={quietButton}>{t("account.backHome")}</Link>
      </Screen>
    );
  }

  const failureNotice = failure && <p role="alert">{t(`account.failures.${failure}`)}</p>;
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
            <input name="dateOfBirth" type="date" required max={today} autoComplete="bday" aria-invalid={invalid} className={field} />
          </label>
          {invalid && <p role="alert">{t("account.age.invalid")}</p>}
          {failureNotice}
          {submit(t("account.continue"))}
        </form>
      )}

      {step === "under-18" && (
        <section aria-labelledby="under-18" className="flex flex-col gap-3">
          <h2 id="under-18" className="text-2xl font-semibold">{t("account.underAge.heading")}</h2>
          {/* After signing in, her email is already on the server: say so honestly. */}
          <p>{turnedAwayAfterSignIn ? t("account.underAge.bodySignedIn") : t("account.underAge.body")}</p>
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
        </form>
      )}

      {step === "code" && (
        <form onSubmit={(event) => { void onCode(event); }} className="flex flex-col gap-3">
          <h2 className="text-2xl font-semibold">{t("account.code.heading")}</h2>
          <p>{t("account.code.why", { email })}</p>
          <label className="flex flex-col gap-1">
            {t("account.code.label")}
            <input name="code" required inputMode="numeric" pattern={CODE_PATTERN} maxLength={6} autoComplete="one-time-code" className={`${field} tracking-widest`} />
          </label>
          {failureNotice}
          {resent && <p role="status">{t("account.code.resent")}</p>}
          {submit(t("account.code.verify"))}
          <button type="button" disabled={busy} onClick={() => { void onResend(); }} className={quietButton}>
            {t("account.code.resend")}
          </button>
          <button type="button" disabled={busy} onClick={() => { show("email"); }} className={quietButton}>
            {t("account.code.changeEmail")}
          </button>
        </form>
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
