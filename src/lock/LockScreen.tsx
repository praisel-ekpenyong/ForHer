import { Link } from "@tanstack/react-router";
import { useEffect, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "../app/services.tsx";
import { DoorwayIcon, LockIcon, PhoneIcon } from "../ui/icons.tsx";
import { Screen } from "../ui/Screen.tsx";
import { useAppLock } from "./AppLock.tsx";
import type { LockState } from "./decision.ts";
import { verifyPin, type PinOutcome } from "./lock.ts";
import { isPin } from "./pin.ts";
import { PinField } from "./PinField.tsx";
import { useWaitText } from "./useWaitText.ts";

type Shown = { kind: "wrong" } | { kind: "wait"; seconds: number } | { kind: "invalid" | "offline" | "unknown" };

function shownFor(outcome: PinOutcome): Shown | null {
  if (outcome.ok) return null;
  switch (outcome.failure) {
    case "wrong":
      return outcome.retryAfterSeconds > 0 ? { kind: "wait", seconds: outcome.retryAfterSeconds } : { kind: "wrong" };
    case "locked":
      return { kind: "wait", seconds: outcome.retryAfterSeconds };
    case "invalid":
    case "offline":
      return { kind: outcome.failure };
    default:
      return { kind: "unknown" };
  }
}

/**
 * What she sees instead of a protected screen. Comfort Mode and 112 are
 * always here, whatever the lock is waiting for, online or not.
 */
export function LockScreen(props: { state: Exclude<LockState, { kind: "open" }> }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { state } = props;

  return (
    <Screen title={t("lock.title")}>
      {state.kind === "checking" && <p role="status" className="panel text-muted">{t("lock.checking")}</p>}
      {state.kind === "offline" && <p className="panel text-muted">{t("lock.offlineIntro")}</p>}
      {state.kind === "signed-out" && (
        <>
          <p className="text-muted">{t("lock.signedOutIntro")}</p>
          <Link to="/signin" viewTransition className="btn btn-primary btn-block">{t("lock.signIn")}</Link>
        </>
      )}
      {state.kind === "pin" && <PinForm newSession={state.newSession} retryAfterSeconds={state.retryAfterSeconds} />}

      <Link to="/comfort" viewTransition className="btn btn-secondary btn-block mt-auto">
        <DoorwayIcon />
        {t("lock.comfort")}
      </Link>
      <button
        type="button"
        onClick={() => { dispatch.open("tel:112"); }}
        className="btn btn-danger-outline btn-block"
      >
        <PhoneIcon />
        {t("lock.call112")}
      </button>
    </Screen>
  );
}

function PinForm(props: { newSession: boolean; retryAfterSeconds: number }) {
  const { t } = useTranslation();
  const lock = useAppLock();
  const waitText = useWaitText();
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Shown | null>(
    props.retryAfterSeconds > 0 ? { kind: "wait", seconds: props.retryAfterSeconds } : null,
  );
  // Seconds left before another try, counted down on screen.
  const [waitLeft, setWaitLeft] = useState(props.retryAfterSeconds);

  useEffect(() => {
    if (waitLeft <= 0) return;
    const timer = setTimeout(() => { setWaitLeft(waitLeft - 1); }, 1_000);
    return () => { clearTimeout(timer); };
  }, [waitLeft]);

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const typed = new FormData(form).get("pin");
    const pin = typeof typed === "string" ? typed : "";
    form.reset();
    if (!isPin(pin)) {
      setShown({ kind: "invalid" });
      return;
    }
    setBusy(true);
    const outcome = await verifyPin(pin);
    setBusy(false);
    if (outcome.ok) {
      lock.unlocked();
      return;
    }
    const next = shownFor(outcome);
    setShown(next);
    if (next?.kind === "wait") setWaitLeft(next.seconds);
  };

  const waiting = waitLeft > 0;

  return (
    <form onSubmit={(event) => { void onSubmit(event); }} className="panel flex flex-col gap-4" noValidate>
      <span className="icon-mark">
        <LockIcon className="size-6" />
      </span>
      <p>{props.newSession ? t("lock.newSessionIntro") : t("lock.pinIntro")}</p>
      <PinField name="pin" label={t("lock.pinLabel")} invalid={shown !== null && !waiting} disabled={busy || waiting} />
      {shown && shown.kind !== "wait" && <p role="alert" className="note-error">{t(`lock.${shown.kind}`)}</p>}
      {shown?.kind === "wait" && waiting && <p role="alert" className="note-error">{t("lock.wait", { time: waitText(waitLeft) })}</p>}
      <button type="submit" disabled={busy || waiting} className="btn btn-primary btn-block">
        {busy ? t("lock.working") : t("lock.unlock")}
      </button>
      <p className="text-[0.9375rem] text-muted">{t("lock.forgot")}</p>
    </form>
  );
}
