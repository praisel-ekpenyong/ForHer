import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useClock, useDispatch } from "../app/services.tsx";
import { recordEvent } from "../events/events.ts";
import { useCircleMembers } from "../circle/circleMembers.ts";
import { shipped } from "../content/content.ts";
import { ESSENTIALS } from "../meals/essentials.ts";
import { useList } from "../preferences/lists.ts";
import { ArrowLeftIcon, BasketIcon, BowlIcon, CircleIcon, DoorwayIcon, MessageIcon } from "../ui/icons.tsx";
import { Screen, topLink } from "../ui/Screen.tsx";
import { circleHeadsUpLink, essentialsForPrep, headsUpMembers, likedMealsForPrep } from "./prepItems.ts";


/**
 * Period Prep (issue #16): the screen the discreet notification opens,
 * about two days before her Period Window. Her Comfort Mode is ready, a
 * restock reminder for the essentials she uses, 2–3 meals she has liked,
 * and a Circle Heads-up prompt for each Circle Member she opted in —
 * tapping one opens WhatsApp/SMS with discreet wording ready, sent from
 * her own phone (ADR-0008). Period Prep is free (ADR-0004). She can also
 * reach it herself from Home; nothing here asks her anything new.
 */
export function PeriodPrepScreen() {
  const { t } = useTranslation();
  const clock = useClock();
  const dispatch = useDispatch();
  // Pilot event (issue #20): Period Prep opened, once per visit, queued on
  // this phone and best-effort — it can never break or block this screen.
  const openedRecorded = useRef(false);
  useEffect(() => {
    if (openedRecorded.current) return;
    openedRecorded.current = true;
    void recordEvent("period-prep-opened", clock.now());
  }, [clock]);
  const members = useCircleMembers();
  const likedMeals = useList("liked-meals");
  const essentials = useList("essentials");

  const restock = essentialsForPrep(essentials.ids, ESSENTIALS);
  const meals = likedMealsForPrep(likedMeals.ids, shipped.meals);
  const nudges = headsUpMembers(members);

  return (
    <Screen
      title={t("periodPrep.title")}
      intro={t("periodPrep.intro")}
      back={<Link to="/" className={topLink}><ArrowLeftIcon className="size-[1.125rem]" />{t("account.backHome")}</Link>}
    >
      <Link to="/comfort" viewTransition className="btn btn-primary btn-block min-h-[3.75rem] text-lg">
        <DoorwayIcon className="size-6" />
        {t("periodPrep.comfortMode")}
      </Link>

      <section aria-labelledby="period-prep-restock-heading" className="panel flex flex-col gap-3">
        <h2 id="period-prep-restock-heading" className="h-section flex items-center gap-2.5">
          <BasketIcon className="size-6 shrink-0 text-ink-soft" />
          {t("periodPrep.restockHeading")}
        </h2>
        {restock.length > 0 ? (
          <>
            <p className="text-muted">{t("periodPrep.restockIntro")}</p>
            <ul className="flex flex-col">
              {restock.map((essential) => (
                <li key={essential} className="flex min-h-11 items-center gap-3 border-b border-line text-lg last:border-b-0">
                  <span aria-hidden="true" className="size-5 shrink-0 rounded-md border-[1.5px] border-line-strong" />
                  {t(`meals.essentials.${essential}`)}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-muted">{t("periodPrep.restockEmpty")}</p>
        )}
      </section>

      <section aria-labelledby="period-prep-meals-heading" className="flex flex-col gap-3">
        <h2 id="period-prep-meals-heading" className="h-section flex items-center gap-2.5">
          <BowlIcon className="size-6 shrink-0 text-ink-soft" />
          {t("periodPrep.mealsHeading")}
        </h2>
        {meals.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {meals.map((meal) => (
              <li key={meal.id} className="panel">
                <div className="flex min-w-0 flex-col gap-1">
                  <h3 className="h-sub">{meal.title}</h3>
                  <p className="text-[0.9375rem] text-muted">{meal.why}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="panel text-muted">{t("periodPrep.mealsEmpty")}</p>
        )}
      </section>

      <section aria-labelledby="period-prep-headsup-heading" className="panel flex flex-col gap-3">
        <h2 id="period-prep-headsup-heading" className="h-section flex items-center gap-2.5">
          <CircleIcon className="size-6 shrink-0 text-ink-soft" />
          {t("periodPrep.headsUpHeading")}
        </h2>
        <p className="text-muted">{t("periodPrep.headsUpIntro")}</p>
        {nudges.length > 0 ? (
          nudges.map((circleMember) => (
            <button
              key={circleMember.id}
              type="button"
              onClick={() => { dispatch.open(circleHeadsUpLink(circleMember)); }}
              className="btn btn-secondary btn-block justify-start text-left"
            >
              <MessageIcon />
              {t("periodPrep.headsUpTo", { name: circleMember.name })}
            </button>
          ))
        ) : (
          <p className="rounded-[var(--radius-control)] bg-canvas px-4 py-3 text-[0.9375rem] text-ink-soft">{t("periodPrep.headsUpNone")}</p>
        )}
      </section>
    </Screen>
  );
}
