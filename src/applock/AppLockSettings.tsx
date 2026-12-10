import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { backendConfigured } from "../backend/backend.ts";
import { requestSync } from "../sync/background.ts";
import { useAppLockManager, useAppLockState, appLockFailureText } from "./AppLock.tsx";
import { isValidPin, type AppLockOutcome } from "./appLock.ts";
import { ChevronRightIcon, LockIcon } from "../ui/icons.tsx";


function formText(event: SubmitEvent<HTMLFormElement>, name: string): string {
  const value = new FormData(event.currentTarget).get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Set, change and remove the App Lock PIN (issue #14), from her account.
 * Every answer comes from the server: a wrong current PIN counts towards
 * the same lockout as unlock tries.
 */
export function AppLockSettings() {
  const { t } = useTranslation();
  const manager = useAppLockManager();
  const state = useAppLockState();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Extract<AppLockOutcome, { ok: false }> | "mismatch" | null>(null);
  const [saved, setSaved] = useState<"set" | "changed" | "removed" | null>(null);

  const run = async (call: () => Promise<AppLockOutcome>, savedAs: "set" | "changed" | "removed") => {
    setBusy(true);
    setFailure(null);
    setSaved(null);
    const outcome = await call();
    setBusy(false);
    if (outcome.ok) {
      setSaved(savedAs);
      // Setting, changing or removing the PIN changes what this session may
      // sync; ask again now rather than at the next retry.
      requestSync();
    } else {
      setFailure(outcome);
      // Wrong-current and lockout answers carry no tries left; ask again so
      // what she sees is the server's count.
      if (outcome.failure === "wrong-pin" || outcome.failure === "locked") void manager.refresh();
    }
    return outcome;
  };

  const onSet = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const pin = formText(event, "newPin");
    if (!isValidPin(pin)) {
      setFailure({ ok: false, failure: "invalid-pin" });
      return;
    }
    if (pin !== formText(event, "confirmPin")) {
      setFailure("mismatch");
      return;
    }
    void run(() => manager.setPin(pin), "set");
  };

  const onChange = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const currentPin = formText(event, "currentPin");
    const newPin = formText(event, "newPin");
    if (!isValidPin(currentPin) || !isValidPin(newPin)) {
      setFailure({ ok: false, failure: "invalid-pin" });
      return;
    }
    if (newPin !== formText(event, "confirmPin")) {
      setFailure("mismatch");
      return;
    }
    void run(() => manager.changePin(currentPin, newPin), "changed");
  };

  const onRemove = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const currentPin = formText(event, "currentPin");
    if (!isValidPin(currentPin)) {
      setFailure({ ok: false, failure: "invalid-pin" });
      return;
    }
    void run(() => manager.removePin(currentPin), "removed");
  };

  const failureText =
    failure === "mismatch"
      ? t("appLock.settings.failures.mismatch")
      : failure
        ? appLockFailureText(t, failure)
        : null;
  const savedText =
    saved === "set" ? t("appLock.settings.saved")
    : saved === "changed" ? t("appLock.settings.pinChanged")
    : saved === "removed" ? t("appLock.settings.pinRemoved")
    : null;

  const pinField = (label: string, name: string) => (
    <label className="field-label">
      {label}
      <input name={name} type="password" required inputMode="numeric" autoComplete="off" className="field tracking-[0.3em]" />
    </label>
  );

  return (
    <section aria-labelledby="app-lock" className="panel flex flex-col gap-3">
      <h2 id="app-lock" className="h-section flex items-center gap-2.5">
        <LockIcon className="size-6 shrink-0 text-ink-soft" />
        {t("appLock.settings.title")}
      </h2>
      <p className="text-muted">{t("appLock.settings.why")}</p>
      {!backendConfigured && <p>{t("appLock.settings.notAvailable")}</p>}

      {backendConfigured && state.hasPin === false && (
        <form onSubmit={onSet} className="mt-1 flex flex-col gap-4" noValidate>
          <h3 className="h-sub">{t("appLock.settings.setHeading")}</h3>
          {pinField(t("appLock.settings.newPin"), "newPin")}
          {pinField(t("appLock.settings.confirmNewPin"), "confirmPin")}
          <button type="submit" disabled={busy} className="btn btn-primary btn-block">
            {busy ? t("account.working") : t("appLock.settings.setButton")}
          </button>
        </form>
      )}

      {backendConfigured && state.hasPin && (
        <>
          <details className="group rounded-[var(--radius-control)] border-[1.5px] border-line">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">
              {t("appLock.settings.changeHeading")}
              <ChevronRightIcon className="size-5 shrink-0 text-ink-soft transition-transform group-open:rotate-90" />
            </summary>
            <form onSubmit={onChange} className="flex flex-col gap-4 px-4 pb-4 pt-1" noValidate>
              <h3 className="sr-only">{t("appLock.settings.changeHeading")}</h3>
              {pinField(t("appLock.settings.currentPin"), "currentPin")}
              {pinField(t("appLock.settings.newPin"), "newPin")}
              {pinField(t("appLock.settings.confirmNewPin"), "confirmPin")}
              <button type="submit" disabled={busy} className="btn btn-primary btn-block">
                {busy ? t("account.working") : t("appLock.settings.changeButton")}
              </button>
            </form>
          </details>
          <details className="group rounded-[var(--radius-control)] border-[1.5px] border-line">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">
              {t("appLock.settings.removeHeading")}
              <ChevronRightIcon className="size-5 shrink-0 text-ink-soft transition-transform group-open:rotate-90" />
            </summary>
            <form onSubmit={onRemove} className="flex flex-col gap-4 px-4 pb-4 pt-1" noValidate>
              <h3 className="sr-only">{t("appLock.settings.removeHeading")}</h3>
              <p className="text-[0.9375rem] text-muted">{t("appLock.settings.removeWhy")}</p>
              {pinField(t("appLock.settings.removeCurrentPin"), "currentPin")}
              <button type="submit" disabled={busy} className="btn btn-secondary btn-block">
                {busy ? t("account.working") : t("appLock.settings.removeButton")}
              </button>
            </form>
          </details>
        </>
      )}

      {failureText && <p role="alert" className="note-error">{failureText}</p>}
      {savedText && <p role="status" className="note-ok">{savedText}</p>}
    </section>
  );
}
