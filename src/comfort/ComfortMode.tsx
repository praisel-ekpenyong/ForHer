import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useClock, useDispatch } from "../app/services.tsx";
import { recordEvent } from "../events/events.ts";
import { useHasWaited } from "../app/patience.ts";
import { useLoadedOnce } from "../app/useLoadedOnce.ts";
import { isPlaceholder, shipped } from "../content/content.ts";
import { BreathingGuide } from "./BreathingGuide.tsx";
import { hasHospitalList, Hospitals, hospitalPosition } from "./Hospitals.tsx";
import { ReliefIllustration } from "./ReliefIllustration.tsx";
import { SupportRequests } from "./SupportRequests.tsx";
import { topLink } from "../ui/Screen.tsx";
import { AlertIcon, ArrowLeftIcon, CheckIcon, DropIcon, PhoneIcon } from "../ui/icons.tsx";
import { helpfulFirst } from "./ordering.ts";
import {
  DEFAULT_COMFORT_PREFERENCES,
  setTechniqueHelpful,
  useStoredComfortPreferences,
} from "./preferences.ts";

const { painRelief, redFlags, hospitals, breathingGuide, hydration } = shipped;

const anyPlaceholder = [...painRelief, ...redFlags, ...hospitals, breathingGuide, hydration].some(
  (item) => item !== undefined && isPlaceholder(item),
);

/**
 * How long parts of the screen wait before showing, so nothing moves once it
 * is shown. Cards and hospitals wait for storage (her helpful marks and saved
 * clinic); hospitals also wait for her location, which sets their order. Both
 * waits run together, so hospitals show within a second. 112 never waits.
 *
 * Her location comes from a fresh read when she already allowed it, and
 * otherwise from the place remembered during setup — never from a read that
 * could prompt her now (some browsers, notably Safari, forget the grant
 * between visits, or have no way to ask about it at all).
 */
const STORAGE_PATIENCE_MS = 500;

/**
 * Comfort Mode: the one screen she reaches when she is in pain. It asks
 * nothing, works offline (all content is bundled), and shows nothing from her
 * history.
 */
export function ComfortMode() {
  const { t } = useTranslation();
  const clock = useClock();
  const dispatch = useDispatch();
  // Pilot event (issue #20): Comfort Mode opened, once per visit. Queued on
  // this phone and best-effort (recordEvent never throws or blocks), so
  // opening Comfort Mode while in pain — online, offline, signed out — can
  // never be slowed or broken by it.
  const openedRecorded = useRef(false);
  useEffect(() => {
    if (openedRecorded.current) return;
    openedRecorded.current = true;
    void recordEvent("comfort-mode-opened", clock.now());
  }, [clock]);
  const storedPreferences = useStoredComfortPreferences();
  const storageAnsweredOrWaitOver = useHasWaited(STORAGE_PATIENCE_MS) || storedPreferences !== undefined;
  const preferences = storedPreferences ?? DEFAULT_COMFORT_PREFERENCES;
  // undefined while still waiting; null when her location isn't known.
  const position = useLoadedOnce(() => (hasHospitalList ? hospitalPosition() : Promise.resolve(null)));
  const showHospitalsSection = hasHospitalList || (storageAnsweredOrWaitOver && preferences.savedClinic !== null);

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Where Home's Comfort Mode card lands when she opens it. */}
      <header className="pb-2 pt-[max(env(safe-area-inset-top),0.75rem)] [view-transition-name:comfort-door]">
        <div className="mx-auto w-full max-w-lg px-5">
          <div className="flex min-h-11 items-center">
            <Link to="/" className={topLink}>
              <ArrowLeftIcon className="size-[1.125rem]" />
              {t("account.backHome")}
            </Link>
          </div>
          <h1 className="h-display mt-6">{t("comfort.title")}</h1>
          <p className="mt-3 max-w-[34ch] text-lg text-ink-soft">{t("comfort.intro")}</p>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-8 px-5 pb-[calc(3rem+env(safe-area-inset-bottom))] pt-6">
        <button
          type="button"
          onClick={() => { dispatch.open("tel:112"); }}
          className="btn btn-danger btn-block min-h-[3.75rem] text-lg"
        >
          <PhoneIcon className="size-6" />
          {t("comfort.call112")}
        </button>

        {anyPlaceholder && <p className="note-placeholder">{t("comfort.placeholderNotice")}</p>}

        {storageAnsweredOrWaitOver && <SupportRequests chosenKinds={preferences.supportRequestKinds} />}

        {painRelief.length > 0 && storageAnsweredOrWaitOver && <ReliefCards helpfulStored={preferences.helpfulTechniques} />}

        {breathingGuide && <BreathingGuide guide={breathingGuide} />}

        {hydration && (
          <section aria-labelledby="hydration" className="panel flex gap-4">
            <span className="icon-mark size-12">
              <DropIcon className="size-6" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 id="hydration" className="h-sub">{hydration.title}</h2>
              <p className="text-muted">{hydration.body}</p>
            </div>
          </section>
        )}

        {redFlags.length > 0 && (
          <section aria-labelledby="red-flags" className="flex flex-col gap-3 rounded-[var(--radius-panel)] border-[1.5px] border-crimson-600 bg-crimson-50 p-5">
            <h2 id="red-flags" className="h-section flex items-center gap-2.5">
              <AlertIcon className="size-6 shrink-0 text-crimson-600" />
              {t("comfort.redFlagsHeading")}
            </h2>
            <ul className="flex flex-col gap-2 pl-1">
              {redFlags.map((flag) => (
                <li key={flag.id} className="flex gap-3">
                  <span aria-hidden="true" className="mt-[0.6rem] size-1.5 shrink-0 rounded-full bg-crimson-600" />
                  <span>{flag.text}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {showHospitalsSection && (
          <section aria-labelledby="hospitals" className="flex flex-col gap-3">
            <h2 id="hospitals" className="h-section">{t("comfort.hospitalsHeading")}</h2>
            {storageAnsweredOrWaitOver && position !== undefined ? (
              <Hospitals savedClinic={preferences.savedClinic} position={position} />
            ) : (
              <p role="status" className="text-muted">{t("comfort.findingHospitals")}</p>
            )}
          </section>
        )}
      </main>
    </div>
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
      <h2 id="relief" className="h-section">{t("comfort.reliefHeading")}</h2>
      {ordered.map((technique) => (
        <article key={technique.id} className="panel flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center">
              <ReliefIllustration id={technique.illustration} />
            </span>
            <h3 className="h-sub text-[1.25rem]">{technique.title}</h3>
          </div>
          <ol className="flex list-decimal flex-col gap-1.5 pl-6 marker:font-semibold marker:text-ink-soft">
            {technique.steps.map((step) => <li key={step} className="pl-1">{step}</li>)}
          </ol>
          <button
            type="button"
            aria-pressed={isHelpful(technique.id)}
            onClick={() => { toggle(technique.id); }}
            className="chip self-start"
          >
            <CheckIcon hidden={false} className="chip-tick size-[1.125rem]" />
            {t("comfort.markHelpful")}
          </button>
        </article>
      ))}
    </section>
  );
}
