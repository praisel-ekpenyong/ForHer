import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "../app/services.tsx";
import { useHasWaited, withPatience } from "../app/patience.ts";
import { useLoadedOnce } from "../app/useLoadedOnce.ts";
import { bundled, isPlaceholder, PLACEHOLDERS_ALLOWED, shippable } from "../content/content.ts";
import { positionIfAllowed, type Position } from "../location/location.ts";
import { BreathingGuide } from "./BreathingGuide.tsx";
import { byDistanceFrom, helpfulFirst, placesToCall } from "./ordering.ts";
import {
  DEFAULT_COMFORT_PREFERENCES,
  setTechniqueHelpful,
  useStoredComfortPreferences,
  type SavedClinic,
} from "./preferences.ts";

const thisBuild = { allowPlaceholders: PLACEHOLDERS_ALLOWED };
const painRelief = shippable(bundled.painRelief, thisBuild);
const redFlags = shippable(bundled.redFlags, thisBuild);
const hospitals = shippable(bundled.hospitals, thisBuild);
const [breathingGuide] = shippable([bundled.breathingGuide], thisBuild);
const [hydration] = shippable([bundled.hydration], thisBuild);
// Before clinician sign-off, production has no hospitals to list: only her clinic, if she saved one.
const hasHospitalList = hospitals.length > 0;

const anyPlaceholder = [...painRelief, ...redFlags, ...hospitals, breathingGuide, hydration].some(
  (item) => item !== undefined && isPlaceholder(item),
);

/**
 * How long parts of the screen wait before showing, so nothing moves once it
 * is shown. Cards and hospitals wait for storage (her helpful marks and saved
 * clinic); hospitals also wait for her location, which sets their order. Both
 * waits run together, so hospitals show within a second. 112 never waits.
 */
const STORAGE_PATIENCE_MS = 500;
const LOCATION_PATIENCE_MS = 1_000;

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
  const storedPreferences = useStoredComfortPreferences();
  const storageAnsweredOrWaitOver = useHasWaited(STORAGE_PATIENCE_MS) || storedPreferences !== undefined;
  const preferences = storedPreferences ?? DEFAULT_COMFORT_PREFERENCES;
  // undefined while still waiting; null when her location isn't known.
  const position = useLoadedOnce(() =>
    hasHospitalList ? withPatience(positionIfAllowed(), LOCATION_PATIENCE_MS, null) : Promise.resolve(null),
  );
  const showHospitalsSection = hasHospitalList || (storageAnsweredOrWaitOver && preferences.savedClinic !== null);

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

      {painRelief.length > 0 && storageAnsweredOrWaitOver && <ReliefCards helpfulStored={preferences.helpfulTechniques} />}

      {breathingGuide && <BreathingGuide guide={breathingGuide} />}

      {hydration && (
        <section aria-labelledby="hydration" className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 id="hydration" className="text-xl font-semibold">💧 {hydration.title}</h2>
          <p>{hydration.body}</p>
        </section>
      )}

      {redFlags.length > 0 && (
        <section aria-labelledby="red-flags" className="flex flex-col gap-2">
          <h2 id="red-flags" className="text-2xl font-semibold">{t("comfort.redFlagsHeading")}</h2>
          <ul className="list-disc pl-6">
            {redFlags.map((flag) => <li key={flag.id}>{flag.text}</li>)}
          </ul>
        </section>
      )}

      {showHospitalsSection && (
        <section aria-labelledby="hospitals" className="flex flex-col gap-3">
          <h2 id="hospitals" className="text-2xl font-semibold">{t("comfort.hospitalsHeading")}</h2>
          {storageAnsweredOrWaitOver && position !== undefined ? (
            <Hospitals savedClinic={preferences.savedClinic} position={position} />
          ) : (
            <p role="status">{t("comfort.findingHospitals")}</p>
          )}
        </section>
      )}
    </main>
  );
}

/**
 * Techniques she marked helpful come first, in the order known when the cards
 * first showed: marking one, or storage answering late, never moves cards
 * under her finger. Her marks catch up with storage either way.
 */
function ReliefCards(props: { helpfulStored: readonly string[] }) {
  const { t } = useTranslation();
  const [ordered] = useState(() => helpfulFirst(painRelief, new Set(props.helpfulStored)));
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  const isHelpful = (id: string) => choices.get(id) ?? props.helpfulStored.includes(id);

  const toggle = (id: string) => {
    const helpful = !isHelpful(id);
    setChoices(new Map(choices).set(id, helpful));
    void setTechniqueHelpful(id, helpful);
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
            aria-pressed={isHelpful(technique.id)}
            onClick={() => { toggle(technique.id); }}
            className="self-start rounded-full border-2 border-berry-700 px-4 py-1 text-sm font-semibold text-berry-800 aria-pressed:bg-berry-700 aria-pressed:text-white"
          >
            {isHelpful(technique.id) ? "✓ " : ""}{t("comfort.markHelpful")}
          </button>
        </article>
      ))}
    </section>
  );
}

/**
 * Her saved clinic first, then hospitals, nearest first when her location is
 * known. The order is fixed when the list first shows, so a tap always calls
 * the place under her finger.
 */
function Hospitals(props: { savedClinic: SavedClinic | null; position: Position | null }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const clinicNow = props.savedClinic && { id: "saved-clinic", ...props.savedClinic, detail: t("comfort.yourClinic") };
  const [clinicWhenShown] = useState(clinicNow);
  const [hospitalsWhenShown] = useState(() =>
    byDistanceFrom(hospitals, props.position).map((hospital) => ({
      id: hospital.id,
      name: hospital.name,
      phone: hospital.phone,
      detail: hospital.area,
    })),
  );
  const places = placesToCall(hospitalsWhenShown, {
    whenShown: clinicWhenShown,
    now: clinicNow,
  });

  return (
    <>
      {hasHospitalList && !props.position && <p className="text-sm">{t("comfort.notByDistance")}</p>}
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
    </>
  );
}
