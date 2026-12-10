import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { backendConfigured } from "../backend/backend.ts";
import { requestSync } from "../sync/background.ts";
import { useAppLockManager, useAppLockState, appLockFailureText } from "./AppLock.tsx";
import { isValidPin, type AppLockOutcome } from "./appLock.ts";

const field = "rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-lg";
const button =
  "rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-50";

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
    <label className="flex flex-col gap-1">
      {label}
      <input name={name} type="password" required inputMode="numeric" autoComplete="off" className={field} />
    </label>
  );

  return (
    <section aria-labelledby="app-lock" className="flex flex-col gap-3">
      <h2 id="app-lock" className="text-2xl font-semibold">{t("appLock.settings.title")}</h2>
      <p>{t("appLock.settings.why")}</p>
      {!backendConfigured && <p>{t("appLock.settings.notAvailable")}</p>}

      {backendConfigured && state.hasPin === false && (
        <form onSubmit={onSet} className="flex flex-col gap-3" noValidate>
          <h3 className="text-xl font-semibold">{t("appLock.settings.setHeading")}</h3>
          {pinField(t("appLock.settings.newPin"), "newPin")}
          {pinField(t("appLock.settings.confirmNewPin"), "confirmPin")}
          <button type="submit" disabled={busy} className={button}>
            {busy ? t("account.working") : t("appLock.settings.setButton")}
          </button>
        </form>
      )}

      {backendConfigured && state.hasPin && (
        <>
          <form onSubmit={onChange} className="flex flex-col gap-3" noValidate>
            <h3 className="text-xl font-semibold">{t("appLock.settings.changeHeading")}</h3>
            {pinField(t("appLock.settings.currentPin"), "currentPin")}
            {pinField(t("appLock.settings.newPin"), "newPin")}
            {pinField(t("appLock.settings.confirmNewPin"), "confirmPin")}
            <button type="submit" disabled={busy} className={button}>
              {busy ? t("account.working") : t("appLock.settings.changeButton")}
            </button>
          </form>
          <form onSubmit={onRemove} className="flex flex-col gap-3" noValidate>
            <h3 className="text-xl font-semibold">{t("appLock.settings.removeHeading")}</h3>
            <p>{t("appLock.settings.removeWhy")}</p>
            {pinField(t("appLock.settings.removeCurrentPin"), "currentPin")}
            <button type="submit" disabled={busy} className={button}>
              {busy ? t("account.working") : t("appLock.settings.removeButton")}
            </button>
          </form>
        </>
      )}

      {failureText && <p role="alert">{failureText}</p>}
      {savedText && <p role="status">{savedText}</p>}
    </section>
  );
}
