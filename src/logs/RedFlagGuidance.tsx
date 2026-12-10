import { useTranslation } from "react-i18next";
import { useLoadedOnce } from "../app/useLoadedOnce.ts";
import { useDispatch } from "../app/services.tsx";
import { hasHospitalList, Hospitals, hospitalPosition } from "../comfort/Hospitals.tsx";
import { useStoredComfortPreferences } from "../comfort/preferences.ts";
import { isPlaceholder, shipped } from "../content/content.ts";
import type { RedFlag } from "../content/redFlags.ts";
import { AlertIcon, PhoneIcon } from "../ui/icons.tsx";

/**
 * Medical-help guidance shown at once when a Log holds a Red Flag (issue
 * #8): a clear message, one-tap 112, and her saved clinic and the Abuja
 * hospitals, nearest first when her location is known — the same list
 * Comfort Mode shows. It names no condition and mentions no medication
 * (ADR-0002); the matched Red Flags are listed in the content's own words.
 * Mounted only while the Log holds a Red Flag, so her location is read
 * (without prompting) only then, and never just for opening the calendar.
 */
export function RedFlagGuidance(props: { flags: readonly RedFlag[] }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const storedPreferences = useStoredComfortPreferences();
  // undefined while still waiting; null when her location isn't known.
  const position = useLoadedOnce(() => (hasHospitalList ? hospitalPosition() : Promise.resolve(null)));
  const showHospitalsSection =
    hasHospitalList || (storedPreferences !== undefined && storedPreferences.savedClinic !== null);
  // Until a clinician signs the lists off they say so on screen, as on the
  // other screens showing them (src/content/signOff.ts).
  const anyPlaceholder = [...props.flags, ...shipped.hospitals].some(isPlaceholder);

  return (
    <section
      aria-labelledby="log-red-flags"
      className="flex flex-col gap-3 rounded-[var(--radius-panel)] border-[1.5px] border-crimson-600 bg-crimson-50 p-4"
    >
      <h3 id="log-red-flags" className="h-section flex items-center gap-2.5 text-crimson-700">
        <AlertIcon className="size-6 shrink-0" />
        {t("logs.redFlags.heading")}
      </h3>
      <p role="alert" className="font-medium">{t("logs.redFlags.body")}</p>
      <ul className="flex flex-col gap-1.5">
        {props.flags.map((flag) => (
          <li key={flag.id} className="flex gap-3">
            <span aria-hidden="true" className="mt-[0.6rem] size-1.5 shrink-0 rounded-full bg-crimson-600" />
            <span>{flag.text}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => { dispatch.open("tel:112"); }}
        className="btn btn-danger btn-block"
      >
        <PhoneIcon />
        {t("logs.redFlags.call112")}
      </button>
      {showHospitalsSection && (
        <section aria-labelledby="log-red-flag-hospitals" className="mt-1 flex flex-col gap-3">
          <h4 id="log-red-flag-hospitals" className="h-sub">
            {t("logs.redFlags.hospitalsHeading")}
          </h4>
          {storedPreferences !== undefined && position !== undefined ? (
            <Hospitals savedClinic={storedPreferences.savedClinic} position={position} />
          ) : (
            <p role="status" className="text-muted">{t("logs.redFlags.findingHospitals")}</p>
          )}
        </section>
      )}
      {anyPlaceholder && (
        <p className="note-placeholder text-crimson-700">
          {t("comfort.placeholderNotice")}
        </p>
      )}
    </section>
  );
}
