import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSignedIn, useUnfinishedAccount } from "../account/account.ts";
import { useClock, useDispatch } from "../app/services.tsx";
import { useOfflineReady } from "../app/useOfflineReady.ts";
import { backendConfigured } from "../backend/backend.ts";
import { LOCALE } from "../i18n/i18n.ts";

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** Placeholder home screen for the walking skeleton. */
export function Home() {
  const { t } = useTranslation();
  const clock = useClock();
  const dispatch = useDispatch();
  const offlineReady = useOfflineReady();
  const signedIn = useSignedIn();
  const unfinished = useUnfinishedAccount(signedIn);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-10">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">
        {t("appName")}
      </h1>
      <p className="text-lg text-ink-700">{t("home.today", { date: dayFormat.format(clock.now()) })}</p>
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
