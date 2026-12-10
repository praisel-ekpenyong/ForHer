import { Link } from "@tanstack/react-router";
import { useEffect, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSignedIn } from "../account/account.ts";
import { backendConfigured } from "../backend/backend.ts";
import {
  type AccountLookup,
  type CircleMemberSummary,
  type SupportAdminFailure,
} from "./supportAdmin.ts";
import { supabaseSupportAdminServer } from "./supabaseSupportAdminServer.ts";

/**
 * Support admin (issue #19): pilot staff look up an account by email, reset
 * a User's App Lock PIN after identity checks on the support line, and
 * remove a Circle Member's phone number when that person asks. This screen
 * is only a convenience over the server RPCs — a normal account gets
 * "not-staff" from every one of them, and no Logs are ever shown here.
 */

const field = "rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-lg";
const button =
  "rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-50";
const quietButton = "text-center font-semibold text-berry-800 underline";

/** Whether this signed-in account holds the staff role (false while checking without a backend). */
export function useIsStaff(): boolean | undefined {
  const [isStaff, setIsStaff] = useState<boolean | undefined>(backendConfigured ? undefined : false);
  useEffect(() => {
    if (!backendConfigured) return;
    let live = true;
    void supabaseSupportAdminServer.isStaff().then((answer) => {
      if (live) setIsStaff(answer);
    });
    return () => {
      live = false;
    };
  }, []);
  return isStaff;
}

type CircleState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "failed"; failure: SupportAdminFailure }
  | { status: "loaded"; members: CircleMemberSummary[] };

export function SupportAdmin() {
  const { t } = useTranslation();
  const signedIn = useSignedIn();
  const isStaff = useIsStaff();
  const [account, setAccount] = useState<AccountLookup | null | undefined>(undefined);
  const [lookupFailure, setLookupFailure] = useState<SupportAdminFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [identityChecked, setIdentityChecked] = useState(false);
  const [pinMessage, setPinMessage] = useState<string | null>(null);
  const [pinFailure, setPinFailure] = useState<SupportAdminFailure | null>(null);
  const [circle, setCircle] = useState<CircleState>({ status: "idle" });
  const [askedFor, setAskedFor] = useState<Record<string, boolean>>({});
  const [removeFailure, setRemoveFailure] = useState<SupportAdminFailure | null>(null);
  const [removedHere, setRemovedHere] = useState<string[]>([]);

  const onLookup = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = new FormData(event.currentTarget).get("email");
    setBusy(true);
    setLookupFailure(null);
    setPinMessage(null);
    setPinFailure(null);
    setRemoveFailure(null);
    setIdentityChecked(false);
    setRemovedHere([]);
    setCircle({ status: "idle" });
    const outcome = await supabaseSupportAdminServer.lookup(typeof typed === "string" ? typed : "");
    setBusy(false);
    if (!outcome.ok) {
      setAccount(undefined);
      setLookupFailure(outcome.failure);
      return;
    }
    setAccount(outcome.account);
  };

  const onResetPin = async () => {
    if (!account || !identityChecked) return;
    setBusy(true);
    setPinFailure(null);
    setPinMessage(null);
    const outcome = await supabaseSupportAdminServer.resetPin(account.userId);
    setBusy(false);
    if (!outcome.ok) {
      setPinFailure(outcome.failure);
      return;
    }
    setIdentityChecked(false);
    setAccount({ ...account, hasAppLockPin: false });
    setPinMessage(outcome.hadPin ? t("admin.pinReset") : t("admin.pinWasNotSet"));
  };

  const onShowCircle = async () => {
    if (!account) return;
    setCircle({ status: "loading" });
    const outcome = await supabaseSupportAdminServer.circleMembers(account.userId);
    setCircle(
      outcome.ok
        ? { status: "loaded", members: outcome.members }
        : { status: "failed", failure: outcome.failure },
    );
  };

  const onRemoveNumber = async (circleMember: CircleMemberSummary) => {
    if (!account || askedFor[circleMember.id] !== true) return;
    setBusy(true);
    setRemoveFailure(null);
    const outcome = await supabaseSupportAdminServer.removeCircleMember(account.userId, circleMember.id);
    setBusy(false);
    if (!outcome.ok) {
      setRemoveFailure(outcome.failure);
      return;
    }
    setRemovedHere([...removedHere, circleMember.id]);
    if (circle.status === "loaded") {
      setCircle({
        status: "loaded",
        members: circle.members.map((listed) =>
          listed.id === circleMember.id
            ? { ...listed, name: null, channel: null, removed: true, hasPhone: false }
            : listed,
        ),
      });
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{t("admin.title")}</h1>
      <p>{t("admin.intro")}</p>

      {!backendConfigured && <p>{t("admin.notAvailable")}</p>}

      {backendConfigured && signedIn === false && (
        <>
          <p>{t("admin.signInNeeded")}</p>
          <Link to="/signin" className={quietButton}>{t("home.signIn")}</Link>
        </>
      )}

      {backendConfigured && signedIn && isStaff === false && <p>{t("admin.notStaff")}</p>}

      {backendConfigured && signedIn && isStaff && (
        <>
          <form onSubmit={(event) => { void onLookup(event); }} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              {t("admin.emailLabel")}
              <input name="email" type="email" required autoComplete="email" className={field} />
            </label>
            {lookupFailure && <p role="alert">{t(`admin.failures.${lookupFailure}`)}</p>}
            <button type="submit" disabled={busy} className={button}>
              {busy ? t("account.working") : t("admin.lookup")}
            </button>
          </form>

          {account === null && <p>{t("admin.noAccount")}</p>}

          {account && (
            <>
              <section className="flex flex-col gap-2">
                <h2 className="font-display text-2xl font-semibold text-berry-800">{t("admin.accountHeading")}</h2>
                <p>{account.email}</p>
                {account.displayName ? <p>{t("admin.displayName", { name: account.displayName })}</p> : <p>{t("admin.noProfile")}</p>}
                <p>{account.hasAppLockPin ? t("admin.pinSet") : t("admin.pinNotSet")}</p>

                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={identityChecked}
                    onChange={(event) => { setIdentityChecked(event.target.checked); }}
                  />
                  <span>{t("admin.identityChecked")}</span>
                </label>
                <button type="button" disabled={busy || !identityChecked} onClick={() => { void onResetPin(); }} className={button}>
                  {t("admin.resetPin")}
                </button>
                {pinFailure && <p role="alert">{t(`admin.failures.${pinFailure}`)}</p>}
                {pinMessage && <p role="status">{pinMessage}</p>}
              </section>

              <section className="flex flex-col gap-2">
                <h2 className="font-display text-2xl font-semibold text-berry-800">{t("admin.circleHeading")}</h2>
                {circle.status !== "loaded" && (
                  <button type="button" disabled={busy || circle.status === "loading"} onClick={() => { void onShowCircle(); }} className={quietButton}>
                    {t("admin.showCircle")}
                  </button>
                )}
                {circle.status === "loading" && <p role="status">{t("admin.checking")}</p>}
                {circle.status === "failed" && <p role="alert">{t(`admin.failures.${circle.failure}`)}</p>}
                {circle.status === "loaded" && circle.members.length === 0 && <p>{t("admin.noCircleMembers")}</p>}
                {circle.status === "loaded" &&
                  circle.members.map((circleMember) => (
                    <div key={circleMember.id} className="flex flex-col gap-1">
                      {circleMember.removed ? (
                        <p>{t("admin.alreadyRemoved")}</p>
                      ) : (
                        <>
                          <p>{circleMember.name}</p>
                          {circleMember.channel && (
                            <p>
                              {circleMember.channel === "whatsapp"
                                ? t("circle.channels.whatsapp")
                                : circleMember.channel === "sms"
                                  ? t("circle.channels.sms")
                                  : circleMember.channel}
                            </p>
                          )}
                          <p>{circleMember.hasPhone ? t("admin.hasPhone") : t("admin.noPhone")}</p>
                          <label className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              checked={askedFor[circleMember.id] === true}
                              onChange={(event) => {
                                setAskedFor({ ...askedFor, [circleMember.id]: event.target.checked });
                              }}
                            />
                            <span>{t("admin.personAsked")}</span>
                          </label>
                          <button
                            type="button"
                            disabled={busy || askedFor[circleMember.id] !== true}
                            onClick={() => { void onRemoveNumber(circleMember); }}
                            className={button}
                          >
                            {t("admin.removeNumber")}
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                {removeFailure && <p role="alert">{t(`admin.failures.${removeFailure}`)}</p>}
                {removedHere.length > 0 && <p role="status">{t("admin.memberRemoved")}</p>}
              </section>
            </>
          )}
        </>
      )}

      <Link to="/" className={quietButton}>{t("account.backHome")}</Link>
    </main>
  );
}
