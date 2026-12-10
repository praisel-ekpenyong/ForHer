import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useClock, useDispatch } from "../app/services.tsx";
import { recordEvent } from "../events/events.ts";
import { useCircleMembers } from "../circle/circleMembers.ts";
import { shipped } from "../content/content.ts";
import { ESSENTIALS } from "../meals/essentials.ts";
import { useList } from "../preferences/lists.ts";
import { circleHeadsUpLink, essentialsForPrep, headsUpMembers, likedMealsForPrep } from "./prepItems.ts";

const button =
  "rounded-2xl bg-berry-700 px-6 py-4 text-center text-lg font-semibold text-white active:bg-berry-800";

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
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-8 px-6 py-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">
        {t("periodPrep.title")}
      </h1>
      <p>{t("periodPrep.intro")}</p>

      <Link to="/comfort" className={button}>
        {t("periodPrep.comfortMode")}
      </Link>

      <section aria-labelledby="period-prep-restock-heading" className="flex flex-col gap-3">
        <h2 id="period-prep-restock-heading" className="text-2xl font-semibold">
          {t("periodPrep.restockHeading")}
        </h2>
        {restock.length > 0 ? (
          <>
            <p>{t("periodPrep.restockIntro")}</p>
            <ul className="flex flex-col gap-1 text-lg">
              {restock.map((essential) => (
                <li key={essential}>{t(`meals.essentials.${essential}`)}</li>
              ))}
            </ul>
          </>
        ) : (
          <p>{t("periodPrep.restockEmpty")}</p>
        )}
      </section>

      <section aria-labelledby="period-prep-meals-heading" className="flex flex-col gap-3">
        <h2 id="period-prep-meals-heading" className="text-2xl font-semibold">
          {t("periodPrep.mealsHeading")}
        </h2>
        {meals.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {meals.map((meal) => (
              <li key={meal.id} className="rounded-2xl bg-white p-4">
                <h3 className="text-xl font-semibold">{meal.title}</h3>
                <p>{meal.why}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("periodPrep.mealsEmpty")}</p>
        )}
      </section>

      <section aria-labelledby="period-prep-headsup-heading" className="flex flex-col gap-3">
        <h2 id="period-prep-headsup-heading" className="text-2xl font-semibold">
          {t("periodPrep.headsUpHeading")}
        </h2>
        <p>{t("periodPrep.headsUpIntro")}</p>
        {nudges.length > 0 ? (
          nudges.map((circleMember) => (
            <button
              key={circleMember.id}
              type="button"
              onClick={() => { dispatch.open(circleHeadsUpLink(circleMember)); }}
              className={button}
            >
              {t("periodPrep.headsUpTo", { name: circleMember.name })}
            </button>
          ))
        ) : (
          <p>{t("periodPrep.headsUpNone")}</p>
        )}
      </section>

      <Link to="/" className="text-center font-semibold text-berry-800 underline">
        {t("account.backHome")}
      </Link>
    </main>
  );
}
