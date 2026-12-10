import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useClock } from "../app/services.tsx";
import { recordEvent } from "../events/events.ts";
import {
  PLUS_MONTHLY_PRICE_LABEL,
  PLUS_YEARLY_PRICE_LABEL,
  PLUS_YEARLY_SAVING_LABEL,
} from "./features.ts";

const button =
  "rounded-2xl bg-berry-700 px-6 py-4 text-center text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-50";

/**
 * The ForHer Plus screen (issue #20; ADR-0004). During the pilot every
 * feature is unlocked and nothing is charged — this screen only shows what
 * Plus would include and its planned prices (see the PLUS_*_PRICE_NAIRA
 * constants in features.ts), and records a plus-interest pilot event when
 * she taps "I'd pay for this". Nothing on ADR-0004's free list is ever
 * gated here.
 */
export function PlusScreen() {
  const { t } = useTranslation();
  const clock = useClock();
  const [interested, setInterested] = useState(false);

  const onPayTap = () => {
    if (interested) return;
    setInterested(true);
    // Best-effort and queued on this phone first: tapping must never fail
    // because the event could not be recorded or sent yet.
    void recordEvent("plus-interest-tapped", clock.now());
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{t("plus.title")}</h1>
      <p>{t("plus.intro")}</p>
      <ul className="list-disc pl-6 text-lg">
        <li>{t("plus.includes.circleMembers")}</li>
        <li>{t("plus.includes.insights")}</li>
        <li>{t("plus.includes.detailedReport")}</li>
        <li>{t("plus.includes.mealPlans")}</li>
      </ul>
      <p className="text-xl font-semibold text-berry-800">
        {t("plus.price", {
          monthly: PLUS_MONTHLY_PRICE_LABEL,
          yearly: PLUS_YEARLY_PRICE_LABEL,
          saving: PLUS_YEARLY_SAVING_LABEL,
        })}
      </p>
      <p>{t("plus.pilotNote")}</p>
      {interested && <p role="status">{t("plus.thanks")}</p>}
      <button type="button" onClick={onPayTap} disabled={interested} className={button}>
        {t("plus.payButton")}
      </button>
      <Link to="/" className="text-center font-semibold text-berry-800 underline">
        {t("account.backHome")}
      </Link>
    </main>
  );
}
