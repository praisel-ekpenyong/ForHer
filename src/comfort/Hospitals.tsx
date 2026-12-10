import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch } from "../app/services.tsx";
import { PhoneIcon } from "../ui/icons.tsx";
import { withPatience } from "../app/patience.ts";
import { shipped } from "../content/content.ts";
import { locationPermission, positionIfAllowed, type Position } from "../location/location.ts";
import { byDistanceFrom, placesToCall } from "./ordering.ts";
import { loadLastKnownPosition, rememberPosition, type SavedClinic } from "./preferences.ts";

const { hospitals } = shipped;

// Before clinician sign-off, production has no hospitals to list: only her clinic, if she saved one.
export const hasHospitalList = hospitals.length > 0;

/**
 * How long her location may take before the hospitals are shown unsorted.
 * The order is then fixed, so nothing moves once it is shown.
 */
const LOCATION_PATIENCE_MS = 1_000;


/**
 * Where she is, for sorting hospitals. Her permission is settled first — a
 * fast lookup that never prompts — so a denial is honoured even when a
 * granted read would be slow. A fresh position is then read within the
 * patience; a slower one is still remembered for next time, but the order
 * shown now never moves. When she has not granted, or the browser cannot
 * say, the place remembered from setup sorts the hospitals instead of any
 * read that could prompt her now. Never prompts: safe in Comfort Mode and
 * when a Log shows Red Flag guidance (issue #8).
 */
export async function hospitalPosition(): Promise<Position | null> {
  const remembered = loadLastKnownPosition();
  const permission = await withPatience(locationPermission(), LOCATION_PATIENCE_MS, "unknown" as const);
  if (permission === "denied") return null;
  if (permission === "granted") {
    const fresh = positionIfAllowed();
    void fresh.then((position) => {
      if (position) void rememberPosition(position);
    });
    const position = await withPatience(fresh, LOCATION_PATIENCE_MS, null);
    if (position) return position;
  }
  return remembered;
}

/**
 * Her saved clinic first, then hospitals, nearest first when her location is
 * known. The order is fixed when the list first shows, so a tap always calls
 * the place under her finger.
 */
export function Hospitals(props: { savedClinic: SavedClinic | null; position: Position | null }) {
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
      {hasHospitalList && !props.position && <p className="text-sm text-muted">{t("comfort.notByDistance")}</p>}
      <ul className="flex flex-col gap-2">
        {places.map((place) => (
          <li key={place.id} className="panel flex items-center justify-between gap-3 py-3.5 pl-4 pr-3">
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{place.name}</p>
              <p className="text-sm text-muted">{place.detail}</p>
            </div>
            <button
              type="button"
              aria-label={t("comfort.callPlace", { name: place.name })}
              onClick={() => { dispatch.open(`tel:${place.phone}`); }}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-sage-600 text-white transition-colors hover:bg-sage-700 active:scale-95"
            >
              <PhoneIcon />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
