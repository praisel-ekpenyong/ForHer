import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePushRegistrar } from "../app/services.tsx";
import {
  disablePeriodPrep,
  enablePeriodPrep,
  type PeriodPrepFailure,
} from "./pushSubscription.ts";
import { supabasePeriodPrepStore } from "./supabasePushStore.ts";

const button =
  "rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-50";

/**
 * Turning Period Prep notifications on and off (issue #16), in Account
 * Settings where she sets things up when calm — never in Comfort Mode, and
 * never as a surprise prompt. Turning it on asks the browser for
 * notification permission, subscribes this phone and stores the
 * subscription; turning it off clears her setting first, so the daily job
 * stops even if this phone cannot be tidied.
 */
export function PeriodPrepSettings(props: { initialOn: boolean }) {
  const { t } = useTranslation();
  const registrar = usePushRegistrar();
  const [on, setOn] = useState(props.initialOn);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<PeriodPrepFailure | null>(null);

  const toggle = async () => {
    setBusy(true);
    setFailure(null);
    const outcome = on
      ? await disablePeriodPrep({ registrar, store: supabasePeriodPrepStore })
      : await enablePeriodPrep({
          registrar,
          store: supabasePeriodPrepStore,
          vapidPublicKey: import.meta.env.VITE_VAPID_PUBLIC_KEY,
        });
    setBusy(false);
    if (outcome.ok) {
      setOn((current) => !current);
    } else {
      setFailure(outcome.failure);
    }
  };

  return (
    <section aria-labelledby="period-prep-settings-heading" className="flex flex-col gap-3">
      <h2 id="period-prep-settings-heading" className="text-2xl font-semibold">
        {t("periodPrep.settings.title")}
      </h2>
      <p>{t("periodPrep.settings.why")}</p>
      <p role="status">{t(on ? "periodPrep.settings.on" : "periodPrep.settings.off")}</p>
      {failure && <p role="alert">{t(`periodPrep.settings.failures.${failure}`)}</p>}
      <button type="button" disabled={busy} onClick={() => { void toggle(); }} className={button}>
        {busy
          ? t("periodPrep.settings.working")
          : t(on ? "periodPrep.settings.disable" : "periodPrep.settings.enable")}
      </button>
    </section>
  );
}
