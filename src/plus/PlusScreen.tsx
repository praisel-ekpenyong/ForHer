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
import { ArrowLeftIcon, CheckIcon, StarIcon } from "../ui/icons.tsx";
import { Screen, topLink } from "../ui/Screen.tsx";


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
    <Screen
      title={t("plus.title")}
      back={<Link to="/" className={topLink}><ArrowLeftIcon className="size-[1.125rem]" />{t("account.backHome")}</Link>}
    >
      <section className="panel flex flex-col gap-4">
        <p className="h-sub">{t("plus.intro")}</p>
        <ul className="flex flex-col gap-3">
          {(["circleMembers", "insights", "detailedReport", "mealPlans"] as const).map((item) => (
            <li key={item} className="flex gap-3 text-lg">
              <StarIcon className="mt-1 size-5 shrink-0 text-ink-soft" />
              {t(`plus.includes.${item}`)}
            </li>
          ))}
        </ul>
        <p className="tabular border-t border-line pt-4 text-xl font-semibold leading-snug text-ink">
          {t("plus.price", {
            monthly: PLUS_MONTHLY_PRICE_LABEL,
            yearly: PLUS_YEARLY_PRICE_LABEL,
            saving: PLUS_YEARLY_SAVING_LABEL,
          })}
        </p>
      </section>
      <p className="rounded-[var(--radius-control)] bg-sage-50 px-4 py-3 text-sage-700">{t("plus.pilotNote")}</p>
      {interested && <p role="status" className="note-ok"><CheckIcon className="mt-0.5 size-5 shrink-0" />{t("plus.thanks")}</p>}
      <button type="button" onClick={onPayTap} disabled={interested} className="btn btn-primary btn-block">
        {t("plus.payButton")}
      </button>
    </Screen>
  );
}
