import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useClock } from "../app/services.tsx";
import { isPlaceholder, shipped } from "../content/content.ts";
import { useList } from "../preferences/lists.ts";
import { ESSENTIALS } from "./essentials.ts";
import { ArrowLeftIcon, CheckIcon } from "../ui/icons.tsx";
import { Screen, topLink } from "../ui/Screen.tsx";

const { meals } = shipped;
const anyPlaceholder = meals.some(isPlaceholder);

/**
 * Food and essentials (#15): meal ideas for period days she can mark as
 * liked, and the essentials she uses. Set up when she is calm; Period Prep
 * uses both later. Saved on this phone first, and synced when she is signed in.
 */
export function MealsAndEssentials() {
  const { t } = useTranslation();
  const clock = useClock();
  const likedMeals = useList("liked-meals");
  const essentials = useList("essentials");

  return (
    <Screen
      title={t("meals.title")}
      back={<Link to="/" className={topLink}><ArrowLeftIcon className="size-[1.125rem]" />{t("account.backHome")}</Link>}
    >
      <section aria-labelledby="meals-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h2 id="meals-heading" className="h-section">{t("meals.mealsHeading")}</h2>
          <p className="text-muted">{t("meals.mealsIntro")}</p>
        </div>
        {anyPlaceholder && <p className="note-placeholder text-ink-soft">{t("meals.placeholderNotice")}</p>}
        {meals.length === 0 && <p className="panel text-muted">{t("meals.noMealsYet")}</p>}
        {meals.map((meal) => {
          const liked = likedMeals.ids?.includes(meal.id) ?? false;
          return (
            <article key={meal.id} className="panel flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="h-sub">{meal.title}</h3>
                <p className="text-[0.9375rem] text-muted">{meal.why}</p>
              </div>
              <button
                type="button"
                aria-pressed={liked}
                disabled={likedMeals.ids === undefined}
                onClick={() => { likedMeals.mark(meal.id, !liked, clock.now()); }}
                className="chip self-start"
              >
                <CheckIcon className="chip-tick size-[1.125rem]" />
                {t("meals.like")}
              </button>
            </article>
          );
        })}
      </section>

      <section aria-labelledby="essentials-heading" className="panel flex flex-col gap-2">
        <h2 id="essentials-heading" className="h-section">{t("meals.essentialsHeading")}</h2>
        <fieldset className="flex flex-col">
          <legend className="mb-1 font-medium">{t("meals.essentialsLegend")}</legend>
          {ESSENTIALS.map((essential) => (
            <label key={essential} className="check-row items-center border-b border-line last:border-b-0">
              <input
                type="checkbox"
                checked={essentials.ids?.includes(essential) ?? false}
                disabled={essentials.ids === undefined}
                onChange={(event) => { essentials.mark(essential, event.currentTarget.checked, clock.now()); }}
                className="mt-0"
              />
              {t(`meals.essentials.${essential}`)}
            </label>
          ))}
        </fieldset>
        <p className="text-[0.9375rem] text-muted">{t("meals.essentialsWhy")}</p>
      </section>
    </Screen>
  );
}
