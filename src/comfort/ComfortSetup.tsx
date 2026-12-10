import { Link } from "@tanstack/react-router";
import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { shipped } from "../content/content.ts";
import { askForPosition } from "../location/location.ts";
import { forgetLastKnownPosition, rememberPosition, saveClinic } from "./preferences.ts";

type LocationState = "not-asked" | "allowed" | "refused";

/** A phone number as it goes into a `tel:` link, or null if it doesn't look like one. */
function toDialable(phone: string): string | null {
  const compact = phone.replace(/[\s().-]/g, "");
  return /^\+?\d{5,15}$/.test(compact) ? compact : null;
}

/**
 * Setting up Comfort Mode, done when she is calm: this is where ForHer asks
 * for location, so Comfort Mode itself never has to.
 */
export function ComfortSetup() {
  const { t } = useTranslation();
  const [location, setLocation] = useState<LocationState>("not-asked");
  const [clinicSaved, setClinicSaved] = useState(false);
  const [phoneInvalid, setPhoneInvalid] = useState(false);

  const allowLocation = async () => {
    const position = await askForPosition();
    // Remembered on this phone only, so Comfort Mode can still sort by
    // distance on browsers that forget the grant between visits. Refusing
    // forgets any place remembered earlier, so it cannot be undone later.
    if (position) await rememberPosition(position);
    else await forgetLastKnownPosition();
    setLocation(position ? "allowed" : "refused");
  };

  const onSaveClinic = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const formText = (field: string) => {
      const value = form.get(field);
      return typeof value === "string" ? value.trim() : "";
    };
    const name = formText("name");
    const phone = toDialable(formText("phone"));
    setPhoneInvalid(phone === null);
    if (!name || !phone) return;
    await saveClinic({ name, phone });
    setClinicSaved(true);
  };

  const field = "rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-lg";
  const button = "rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800";

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-8 px-6 py-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{t("setup.title")}</h1>
      <p className="text-lg">{t("setup.intro")}</p>

      {/* Location only sorts hospitals: with none to list (before sign-off), don't ask for it. */}
      {shipped.hospitals.length > 0 && (
        <section aria-labelledby="setup-location" className="flex flex-col gap-3">
          <h2 id="setup-location" className="text-2xl font-semibold">{t("setup.locationHeading")}</h2>
          <p>{t("setup.locationWhy")}</p>
          <button type="button" onClick={() => { void allowLocation(); }} className={button}>
            {t("setup.allowLocation")}
          </button>
          {location !== "not-asked" && (
            <p role="status">{location === "allowed" ? t("setup.locationAllowed") : t("setup.locationRefused")}</p>
          )}
        </section>
      )}

      <section aria-labelledby="setup-clinic" className="flex flex-col gap-3">
        <h2 id="setup-clinic" className="text-2xl font-semibold">{t("setup.clinicHeading")}</h2>
        <p>{t("setup.clinicWhy")}</p>
        <form onSubmit={(event) => { void onSaveClinic(event); }} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            {t("setup.clinicName")}
            <input name="name" required autoComplete="off" className={field} />
          </label>
          <label className="flex flex-col gap-1">
            {t("setup.clinicPhone")}
            <input name="phone" type="tel" required autoComplete="off" aria-invalid={phoneInvalid} className={field} />
          </label>
          {phoneInvalid && <p role="alert">{t("setup.clinicPhoneInvalid")}</p>}
          <button type="submit" className={button}>{t("setup.saveClinic")}</button>
          {clinicSaved && <p role="status">{t("setup.clinicSaved")}</p>}
        </form>
      </section>

      <Link to="/comfort" className="text-center text-lg font-semibold text-berry-800 underline">
        {t("setup.openComfortMode")}
      </Link>
    </main>
  );
}
