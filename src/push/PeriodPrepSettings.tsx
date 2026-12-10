import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePushRegistrar } from "../app/services.tsx";
import {
  disablePeriodPrep,
  enablePeriodPrep,
  type PeriodPrepFailure,
} from "./pushSubscription.ts";
import { supabasePeriodPrepStore } from "./supabasePushStore.ts";
import { BasketIcon } from "../ui/icons.tsx";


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
    <section aria-labelledby="period-prep-settings-heading" className="panel flex flex-col gap-3">
      <h2 id="period-prep-settings-heading" className="h-section flex items-center gap-2.5">
        <BasketIcon className="size-6 shrink-0 text-ink-soft" />
        {t("periodPrep.settings.title")}
      </h2>
      <p className="text-[0.9375rem] text-muted">{t("periodPrep.settings.why")}</p>
      <p role="status" className="flex items-center gap-2.5 font-medium">
        <span aria-hidden="true" className={`size-2.5 rounded-full ${on ? "bg-sage-600" : "bg-line-strong"}`} />
        {t(on ? "periodPrep.settings.on" : "periodPrep.settings.off")}
      </p>
      {failure && <p role="alert" className="note-error">{t(`periodPrep.settings.failures.${failure}`)}</p>}
      <button type="button" disabled={busy} onClick={() => { void toggle(); }} className={`btn btn-block ${on ? "btn-secondary" : "btn-primary"}`}>
        {busy
          ? t("periodPrep.settings.working")
          : t(on ? "periodPrep.settings.disable" : "periodPrep.settings.enable")}
      </button>
    </section>
  );
}
