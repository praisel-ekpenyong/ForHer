import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useClock, usePushRegistrar } from "../app/services.tsx";
import { recordEvent } from "../events/events.ts";
import { syncEvents } from "../sync/eventSync.ts";
import { supabaseEventServer } from "../sync/supabaseEventServer.ts";
import { useIsStaff } from "../admin/SupportAdmin.tsx";
import { AppLockSettings } from "../applock/AppLockSettings.tsx";
import { DoctorReportExport } from "../report/DoctorReportExport.tsx";
import { PeriodPrepSettings } from "../push/PeriodPrepSettings.tsx";
import { backendConfigured } from "../backend/backend.ts";
import { changeDisplayName, loadProfile, signOut, useSignedIn, type Failure, type Profile } from "./account.ts";
import { DISPLAY_NAME_MAX, displayNameFrom } from "./displayName.ts";
import { quickWipeNow, type QuickWipeOutcome } from "./quickWipe.ts";
import { realQuickWipeDeps } from "./supabaseQuickWipeServer.ts";

const field = "rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-lg";
const button =
  "rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-50";
const quietButton = "text-center font-semibold text-berry-800 underline";

/** Her account: change her display name (issue #3), sign out, and Quick Wipe (issue #18). */
export function AccountSettings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signedIn = useSignedIn();
  const isStaff = useIsStaff();
  // undefined while loading or if it failed; see `loadFailed`.
  const [profile, setProfile] = useState<Profile | null>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmingWipe, setConfirmingWipe] = useState(false);
  const [wipeNote, setWipeNote] = useState<QuickWipeOutcome | null>(null);
  const pushRegistrar = usePushRegistrar();
  const clock = useClock();

  useEffect(() => {
    if (!signedIn) return;
    void loadProfile().then((loaded) => {
      setProfile(loaded);
      setLoadFailed(loaded === undefined);
    });
  }, [signedIn]);

  const onSave = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaved(false);
    setFailure(null);
    const typed = new FormData(event.currentTarget).get("displayName");
    const name = displayNameFrom(typeof typed === "string" ? typed : "");
    setInvalid(name === null);
    if (!name) return;
    setBusy(true);
    const outcome = await changeDisplayName(name).catch(() => ({ ok: false, failure: "offline" }) as const);
    setBusy(false);
    if (outcome.ok) {
      setSaved(true);
      if (profile) setProfile({ ...profile, displayName: name });
    } else {
      setFailure(outcome.failure);
    }
  };

  const onSignOut = async () => {
    await signOut();
    await navigate({ to: "/" });
  };

  /** Quick Wipe (issue #18): the phone is wiped at once, online or off; a pending server deletion finishes when she is back online. */
  const onQuickWipe = async () => {
    setBusy(true);
    const deps = realQuickWipeDeps();
    const outcome = await quickWipeNow({
      ...deps,
      unsubscribePush: () => pushRegistrar.unsubscribe(),
      // Pilot event (issue #20): record the quick-wipe and, when online, push
      // her queued events before the wipe deletes them with her account.
      // Offline there is nothing to push to, and the phone wipe below clears
      // the local queue like everything else. Best-effort either way.
      recordQuickWipeEvent: async () => {
        await recordEvent("quick-wipe", clock.now());
        if (typeof navigator !== "undefined" && navigator.onLine) {
          await syncEvents(supabaseEventServer);
        }
      },
    }).catch((): QuickWipeOutcome => "pending");
    setBusy(false);
    if (outcome === "pending") {
      setWipeNote(outcome);
      return;
    }
    await navigate({ to: "/" });
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{t("account.settings.title")}</h1>

      {(!backendConfigured || signedIn === false) && (
        <>
          <p>{backendConfigured ? t("account.settings.notSignedIn") : t("account.notAvailable")}</p>
          {backendConfigured && <Link to="/signin" className={quietButton}>{t("home.signIn")}</Link>}
        </>
      )}

      {signedIn && loadFailed && <p role="alert">{t("account.settings.loadFailed")}</p>}

      {signedIn && profile === null && (
        <Link to="/finish" className={quietButton}>{t("home.finishAccount")}</Link>
      )}

      {signedIn && profile && (
        <form onSubmit={(event) => { void onSave(event); }} className="flex flex-col gap-3" noValidate>
          <label className="flex flex-col gap-1">
            {t("account.name.label")}
            <input name="displayName" required maxLength={DISPLAY_NAME_MAX} defaultValue={profile.displayName} autoComplete="nickname" aria-invalid={invalid} className={field} />
          </label>
          <p>{t("account.name.why")}</p>
          {invalid && <p role="alert">{t("account.name.invalid", { max: DISPLAY_NAME_MAX })}</p>}
          {failure && <p role="alert">{t(`account.failures.${failure}`)}</p>}
          <button type="submit" disabled={busy} className={button}>
            {busy ? t("account.working") : t("account.settings.save")}
          </button>
          {saved && <p role="status">{t("account.settings.nameSaved")}</p>}
        </form>
      )}

      {signedIn && profile && <AppLockSettings />}

      {signedIn && profile && <PeriodPrepSettings initialOn={profile.periodPrepOn} />}

      {signedIn && !confirmingWipe && (
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-semibold text-berry-800">{t("account.quickWipe.title")}</h2>
          <p>{t("account.quickWipe.intro")}</p>
          <button type="button" onClick={() => { setConfirmingWipe(true); }} className={quietButton}>
            {t("account.quickWipe.title")}
          </button>
        </div>
      )}

      {signedIn && confirmingWipe && (
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-semibold text-berry-800">{t("account.quickWipe.confirmHeading")}</h2>
          <p>{t("account.quickWipe.confirmBody")}</p>
          <p>{t("account.quickWipe.confirmBackups")}</p>
          <p>{t("account.quickWipe.confirmMessages")}</p>
          <button type="button" onClick={() => { void onQuickWipe(); }} disabled={busy} className={button}>
            {busy ? t("account.quickWipe.working") : t("account.quickWipe.confirmButton")}
          </button>
          <button type="button" onClick={() => { setConfirmingWipe(false); }} disabled={busy} className={quietButton}>
            {t("account.quickWipe.cancel")}
          </button>
        </div>
      )}

      {wipeNote === "pending" && <p role="status">{t("account.quickWipe.pendingNote")}</p>}

      {/* Shown whenever she is signed in, even if her Profile could not be
          loaded just now (e.g. offline): the report and export are made
          from this phone's data, and her name and cycle answers are
          optional extras in both. */}
      {signedIn && <DoctorReportExport profile={profile ?? null} />}

      {signedIn && isStaff && (
        <Link to="/admin" className={quietButton}>{t("admin.link")}</Link>
      )}
      {signedIn && (
        <button type="button" onClick={() => { void onSignOut(); }} className={quietButton}>
          {t("account.settings.signOut")}
        </button>
      )}

      <Link to="/" className={quietButton}>{t("account.backHome")}</Link>
    </main>
  );
}
