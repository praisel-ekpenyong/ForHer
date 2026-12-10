import { Link } from "@tanstack/react-router";
import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { askForPosition } from "../location/location.ts";
import { SUPPORT_REQUEST_KINDS, type SupportRequestKind } from "../support-requests/composer.ts";
import {
  forgetLastKnownPosition,
  rememberPosition,
  saveClinic,
  setSupportRequestKinds,
  useStoredComfortPreferences,
} from "./preferences.ts";
import { ArrowLeftIcon, CheckIcon, DoorwayIcon, MessageIcon, PhoneIcon, PinIcon } from "../ui/icons.tsx";
import { Screen, topLink } from "../ui/Screen.tsx";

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
  const storedPreferences = useStoredComfortPreferences();
  const [location, setLocation] = useState<LocationState>("not-asked");
  const [clinicSaved, setClinicSaved] = useState(false);
  const [phoneInvalid, setPhoneInvalid] = useState(false);
  const [kinds, setKinds] = useState<readonly SupportRequestKind[] | undefined>(undefined);
  const shownKinds = kinds ?? storedPreferences?.supportRequestKinds;

  const chooseKind = (kind: SupportRequestKind, chosen: boolean) => {
    if (!shownKinds) return;
    const next = SUPPORT_REQUEST_KINDS.filter((candidate) =>
      candidate === kind ? chosen : shownKinds.includes(candidate),
    );
    // Comfort Mode must always offer her a way to ask for help.
    if (next.length === 0) return;
    setKinds(next);
    void setSupportRequestKinds(next);
  };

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

  return (
    <Screen
      title={t("setup.title")}
      intro={t("setup.intro")}
      back={<Link to="/" className={topLink}><ArrowLeftIcon className="size-[1.125rem]" />{t("account.backHome")}</Link>}
    >
      {/* Location sorts hospitals and can attach to a Support Request (issue #11),
          so setup asks for it whether or not any hospitals are listed yet. */}
      <section aria-labelledby="setup-location" className="panel flex flex-col gap-3">
        <h2 id="setup-location" className="h-section flex items-center gap-2.5">
          <PinIcon className="size-6 shrink-0 text-ink-soft" />
          {t("setup.locationHeading")}
        </h2>
        <p className="text-[0.9375rem] text-muted">{t("setup.locationWhy")}</p>
        <button type="button" onClick={() => { void allowLocation(); }} className="btn btn-primary btn-block mt-1">
          {t("setup.allowLocation")}
        </button>
        {location !== "not-asked" && (
          <p role="status" className={location === "allowed" ? "note-ok" : "rounded-[var(--radius-control)] bg-canvas px-4 py-3 text-ink-soft"}>
            {location === "allowed" ? t("setup.locationAllowed") : t("setup.locationRefused")}
          </p>
        )}
      </section>

      <section aria-labelledby="setup-support-requests" className="panel flex flex-col gap-3">
        <h2 id="setup-support-requests" className="h-section flex items-center gap-2.5">
          <MessageIcon className="size-6 shrink-0 text-ink-soft" />
          {t("setup.supportRequestsHeading")}
        </h2>
        <p className="text-[0.9375rem] text-muted">{t("setup.supportRequestsWhy")}</p>
        <fieldset className="flex flex-col">
          <legend className="mb-1 font-medium">{t("setup.supportRequestsLegend")}</legend>
          {SUPPORT_REQUEST_KINDS.map((kind) => (
            <label key={kind} className="check-row items-center border-b border-line last:border-b-0">
              <input
                type="checkbox"
                checked={shownKinds?.includes(kind) ?? false}
                disabled={shownKinds === undefined}
                onChange={(event) => { chooseKind(kind, event.currentTarget.checked); }}
                className="mt-0"
              />
              {t(`circle.form.kinds.${kind}`)}
            </label>
          ))}
        </fieldset>
      </section>

      <section aria-labelledby="setup-clinic" className="panel flex flex-col gap-3">
        <h2 id="setup-clinic" className="h-section flex items-center gap-2.5">
          <PhoneIcon className="size-6 shrink-0 text-ink-soft" />
          {t("setup.clinicHeading")}
        </h2>
        <p className="text-[0.9375rem] text-muted">{t("setup.clinicWhy")}</p>
        <form onSubmit={(event) => { void onSaveClinic(event); }} className="flex flex-col gap-4">
          <label className="field-label">
            {t("setup.clinicName")}
            <input name="name" required autoComplete="off" className="field" />
          </label>
          <label className="field-label">
            {t("setup.clinicPhone")}
            <input name="phone" type="tel" required autoComplete="off" aria-invalid={phoneInvalid} className="field tabular" />
          </label>
          {phoneInvalid && <p role="alert" className="note-error">{t("setup.clinicPhoneInvalid")}</p>}
          <button type="submit" className="btn btn-secondary btn-block">{t("setup.saveClinic")}</button>
          {clinicSaved && <p role="status" className="note-ok"><CheckIcon className="mt-0.5 size-5" />{t("setup.clinicSaved")}</p>}
        </form>
      </section>

      <Link to="/comfort" viewTransition className="btn btn-primary btn-block">
        <DoorwayIcon />
        {t("setup.openComfortMode")}
      </Link>
    </Screen>
  );
}
