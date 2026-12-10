import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useClock } from "../app/services.tsx";
import { isPlaceholder, shipped } from "../content/content.ts";
import { useList } from "../preferences/lists.ts";
import { ESSENTIALS } from "./essentials.ts";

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
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-8 px-6 py-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{t("meals.title")}</h1>

      <section aria-labelledby="meals-heading" className="flex flex-col gap-4">
        <h2 id="meals-heading" className="text-2xl font-semibold">{t("meals.mealsHeading")}</h2>
        <p>{t("meals.mealsIntro")}</p>
        {anyPlaceholder && <p className="text-sm text-ink-700">{t("meals.placeholderNotice")}</p>}
        {meals.length === 0 && <p>{t("meals.noMealsYet")}</p>}
        {meals.map((meal) => {
          const liked = likedMeals.ids?.includes(meal.id) ?? false;
          return (
            <article key={meal.id} className="flex flex-col gap-2 rounded-2xl bg-white p-4">
              <h3 className="text-xl font-semibold">{meal.title}</h3>
              <p>{meal.why}</p>
              <button
                type="button"
                aria-pressed={liked}
                disabled={likedMeals.ids === undefined}
                onClick={() => { likedMeals.setListed(meal.id, !liked, clock.now()); }}
                className="self-start rounded-full border-2 border-berry-700 px-4 py-1 text-sm font-semibold text-berry-800 aria-pressed:bg-berry-700 aria-pressed:text-white"
              >
                {liked ? "✓ " : ""}{t("meals.like")}
              </button>
            </article>
          );
        })}
      </section>

      <section aria-labelledby="essentials-heading" className="flex flex-col gap-3">
        <h2 id="essentials-heading" className="text-2xl font-semibold">{t("meals.essentialsHeading")}</h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2">{t("meals.essentialsLegend")}</legend>
          {ESSENTIALS.map((essential) => (
            <label key={essential} className="flex items-center gap-3 text-lg">
              <input
                type="checkbox"
                checked={essentials.ids?.includes(essential) ?? false}
                disabled={essentials.ids === undefined}
                onChange={(event) => { essentials.setListed(essential, event.currentTarget.checked, clock.now()); }}
                className="size-5 accent-berry-700"
              />
              {t(`meals.essentials.${essential}`)}
            </label>
          ))}
        </fieldset>
        <p className="text-sm text-ink-700">{t("meals.essentialsWhy")}</p>
      </section>

      <Link to="/" className="text-center font-semibold text-berry-800 underline">{t("account.backHome")}</Link>
    </main>
  );
}
