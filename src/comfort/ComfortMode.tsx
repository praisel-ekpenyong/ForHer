import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "../app/services.tsx";
import { bundled, isPlaceholder, shippable } from "../content/content.ts";
import { BreathingGuide } from "./BreathingGuide.tsx";
import { positionIfAllowed } from "../location/location.ts";
import { byDistanceFrom, helpfulFirst, type Position } from "./ordering.ts";
import { setTechniqueHelpful, useComfortPreferencesAtOpen, type SavedClinic } from "./preferences.ts";

const painRelief = shippable(bundled.painRelief);
const redFlags = shippable(bundled.redFlags);
const hospitals = shippable(bundled.hospitals);
const [breathingGuide] = shippable([bundled.breathingGuide]);
const [hydration] = shippable([bundled.hydration]);

const anyPlaceholder = [...painRelief, ...redFlags, ...hospitals, breathingGuide, hydration].some(
  (item) => item !== undefined && isPlaceholder(item),
);

const callButton =
  "rounded-2xl bg-berry-700 px-5 py-3 font-semibold text-white active:bg-berry-800";

/**
 * Comfort Mode: the one screen she reaches when she is in pain. It asks
 * nothing, works offline (all content is bundled), and shows nothing from her
 * history.
 */
export function ComfortMode() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const preferences = useComfortPreferencesAtOpen();

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-8 px-6 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{t("comfort.title")}</h1>
        <p className="text-lg">{t("comfort.intro")}</p>
        {anyPlaceholder && (
          <p className="rounded-xl border border-dashed border-berry-700 px-3 py-2 text-sm">
            {t("comfort.placeholderNotice")}
          </p>
        )}
      </header>

      <button
        type="button"
        onClick={() => { dispatch.open("tel:112"); }}
        className="rounded-2xl bg-berry-700 px-6 py-4 text-lg font-semibold text-white active:bg-berry-800"
      >
        {t("comfort.call112")}
      </button>

      {preferences && <ReliefCards helpfulAtOpen={preferences.helpfulTechniques} />}

      {breathingGuide && <BreathingGuide guide={breathingGuide} />}

      {hydration && (
        <section aria-labelledby="hydration" className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 id="hydration" className="text-xl font-semibold">💧 {hydration.title}</h2>
          <p>{hydration.body}</p>
        </section>
      )}

      <section aria-labelledby="red-flags" className="flex flex-col gap-2">
        <h2 id="red-flags" className="text-2xl font-semibold">{t("comfort.redFlagsHeading")}</h2>
        <ul className="list-disc pl-6">
          {redFlags.map((flag) => <li key={flag.id}>{flag.text}</li>)}
        </ul>
      </section>

      <Hospitals savedClinic={preferences?.savedClinic ?? null} />
    </main>
  );
}

/**
 * Techniques she marked helpful come first, in the order saved when Comfort
 * Mode opened: marking one doesn't move cards under her finger.
 */
function ReliefCards(props: { helpfulAtOpen: readonly string[] }) {
  const { t } = useTranslation();
  const [ordered] = useState(() => helpfulFirst(painRelief, new Set(props.helpfulAtOpen)));
  const [helpful, setHelpful] = useState(() => new Set(props.helpfulAtOpen));

  const toggle = (id: string) => {
    const next = new Set(helpful);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setHelpful(next);
    void setTechniqueHelpful(id, next.has(id));
  };

  return (
    <section aria-labelledby="relief" className="flex flex-col gap-4">
      <h2 id="relief" className="text-2xl font-semibold">{t("comfort.reliefHeading")}</h2>
      {ordered.map((technique) => (
        <article key={technique.id} className="flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="text-3xl">{technique.illustration}</span>
            <h3 className="text-xl font-semibold">{technique.title}</h3>
          </div>
          <ol className="list-decimal pl-6">
            {technique.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <button
            type="button"
            aria-pressed={helpful.has(technique.id)}
            onClick={() => { toggle(technique.id); }}
            className="self-start rounded-full border-2 border-berry-700 px-4 py-1 text-sm font-semibold text-berry-800 aria-pressed:bg-berry-700 aria-pressed:text-white"
          >
            {helpful.has(technique.id) ? "✓ " : ""}{t("comfort.markHelpful")}
          </button>
        </article>
      ))}
    </section>
  );
}

/** Her location, only if she allowed it during setup. Never asks. */
function usePositionIfAllowed(): Position | null {
  const [position, setPosition] = useState<Position | null>(null);
  useEffect(() => {
    let mounted = true;
    void positionIfAllowed().then((found) => {
      if (mounted) setPosition(found);
    });
    return () => {
      mounted = false;
    };
  }, []);
  return position;
}

/** Her saved clinic first, then hospitals, nearest first when her location is known. */
function Hospitals(props: { savedClinic: SavedClinic | null }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const ordered = byDistanceFrom(hospitals, usePositionIfAllowed());
  const places = [
    ...(props.savedClinic ? [{ id: "saved-clinic", ...props.savedClinic, detail: t("comfort.yourClinic") }] : []),
    ...ordered.map((hospital) => ({ id: hospital.id, name: hospital.name, phone: hospital.phone, detail: hospital.area })),
  ];

  return (
    <section aria-labelledby="hospitals" className="flex flex-col gap-3">
      <h2 id="hospitals" className="text-2xl font-semibold">{t("comfort.hospitalsHeading")}</h2>
      <ul className="flex flex-col gap-3">
        {places.map((place) => (
          <li key={place.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
            <div>
              <p className="font-semibold">{place.name}</p>
              <p className="text-sm">{place.detail}</p>
            </div>
            <button
              type="button"
              aria-label={t("comfort.callPlace", { name: place.name })}
              onClick={() => { dispatch.open(`tel:${place.phone}`); }}
              className={callButton}
            >
              📞
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
