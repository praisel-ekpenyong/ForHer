import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { LockIcon } from "../ui/icons.tsx";
import { useAppLock } from "./AppLock.tsx";
import { removePin, setPin, type PinOutcome } from "./lock.ts";
import { isPin } from "./pin.ts";
import { PinField } from "./PinField.tsx";
import { useWaitText } from "./useWaitText.ts";

type Message =
  | { kind: "saved" | "removed" | "mismatch" | "invalid" | "wrong" | "offline" | "unknown" }
  | { kind: "wait"; seconds: number };

function failureMessage(outcome: Exclude<PinOutcome, { ok: true }>): Message {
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

function typedIn(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value : "";
}

/** Turn App Lock on or off, or change the PIN (ADR-0009). Needs the server. */
export function PinSettings() {
  const { t } = useTranslation();
  const lock = useAppLock();
  const waitText = useWaitText();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  if (lock.server === undefined) return null;
  if (lock.server === "unreachable") {
    return (
      <section aria-labelledby="app-lock" className="panel flex flex-col gap-3">
        <h2 id="app-lock" className="h-section flex items-center gap-2.5">
          <LockIcon className="size-6 shrink-0 text-ink-soft" />
          {t("lock.settings.heading")}
        </h2>
        <p className="text-muted">{t("lock.settings.offline")}</p>
      </section>
    );
  }
  const pinSet = lock.server.pinSet;

  const run = async (form: HTMLFormElement, call: () => Promise<PinOutcome>, success: "saved" | "removed") => {
    setBusy(true);
    setMessage(null);
    const outcome = await call();
    form.reset();
    setBusy(false);
    if (!outcome.ok) {
      setMessage(failureMessage(outcome));
      return;
    }
    setMessage({ kind: success });
    if (success === "removed") lock.refresh();
    else lock.unlocked();
  };

  const onSave = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const current = pinSet ? typedIn(form, "currentPin") : null;
    const next = typedIn(form, "newPin");
    const confirmed = typedIn(form, "confirmPin");
    if (!isPin(next) || (current !== null && !isPin(current))) {
      form.reset();
      setMessage({ kind: "invalid" });
      return;
    }
    if (next !== confirmed) {
      form.reset();
      setMessage({ kind: "mismatch" });
      return;
    }
    void run(form, () => setPin(next, current), "saved");
  };

  const onRemove = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const current = typedIn(form, "pinToRemove");
    if (!isPin(current)) {
      form.reset();
      setMessage({ kind: "invalid" });
      return;
    }
    void run(form, () => removePin(current), "removed");
  };

  const messageText = (shown: Message): string => {
    switch (shown.kind) {
      case "wait":
        return t("lock.wait", { time: waitText(shown.seconds) });
      case "saved":
      case "removed":
      case "mismatch":
        return t(`lock.settings.${shown.kind}`);
      default:
        return t(`lock.${shown.kind}`);
    }
  };

  return (
    <section aria-labelledby="app-lock" className="panel flex flex-col gap-3">
      <h2 id="app-lock" className="h-section flex items-center gap-2.5">
        <LockIcon className="size-6 shrink-0 text-ink-soft" />
        {t("lock.settings.heading")}
      </h2>
      <p>{pinSet ? t("lock.settings.on") : t("lock.settings.off")}</p>
      <p className="text-[0.9375rem] text-muted">{t("lock.settings.honest")}</p>

      <form onSubmit={onSave} className="mt-1 flex flex-col gap-4" noValidate>
        {pinSet && <PinField name="currentPin" label={t("lock.settings.currentPin")} disabled={busy} />}
        <PinField name="newPin" label={t("lock.settings.newPin")} disabled={busy} />
        <PinField name="confirmPin" label={t("lock.settings.confirmPin")} disabled={busy} />
        <button type="submit" disabled={busy} className="btn btn-primary btn-block">
          {pinSet ? t("lock.settings.change") : t("lock.settings.set")}
        </button>
      </form>

      {pinSet && (
        <form onSubmit={onRemove} className="flex flex-col gap-4" noValidate>
          <PinField name="pinToRemove" label={t("lock.settings.pinToRemove")} disabled={busy} />
          <button type="submit" disabled={busy} className="btn btn-secondary btn-block">{t("lock.settings.remove")}</button>
        </form>
      )}

      {message && (
        <p
          role={message.kind === "saved" || message.kind === "removed" ? "status" : "alert"}
          className={message.kind === "saved" || message.kind === "removed" ? "note-ok" : "note-error"}
        >
          {messageText(message)}
        </p>
      )}
    </section>
  );
}
