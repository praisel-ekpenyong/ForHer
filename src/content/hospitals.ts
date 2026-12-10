import { PLACEHOLDER_V1, PLACEHOLDERS_ALLOWED, type ContentItem } from "./signOff.ts";

// PLACEHOLDER list. These are not real hospitals and the numbers dial nowhere:
// the real list of Abuja hospitals with 24-hour emergency care, with checked
// phone numbers and coordinates, comes with clinician review (spec,
// "Further notes"). Coordinates are rough district centres. Dr James Smith
// (Gynaecologist) signed off the Red Flag list on 2026-12-10 (redFlags.ts);
// this hospital list stays placeholder until he supplies the real list —
// never flip these invented entries to signed-off.
// Placeholders stay inside `PLACEHOLDERS_ALLOWED ? … : …` so production builds
// drop them entirely (signOff.ts). A signed-off item goes outside the guard;
// if its wording changes, it goes back inside as a placeholder until signed off again.

export interface Hospital extends ContentItem {
  name: string;
  area: string;
  /** International format, as it goes into a `tel:` link. */
  phone: string;
  latitude: number;
  longitude: number;
}

export const hospitals: readonly Hospital[] = PLACEHOLDERS_ALLOWED
  ? [
      { id: "garki", ...PLACEHOLDER_V1, name: "Placeholder Hospital Garki", area: "Garki", phone: "+2340000000001", latitude: 9.0347, longitude: 7.4895 },
      { id: "wuse", ...PLACEHOLDER_V1, name: "Placeholder Hospital Wuse", area: "Wuse", phone: "+2340000000002", latitude: 9.0697, longitude: 7.4735 },
      { id: "maitama", ...PLACEHOLDER_V1, name: "Placeholder Hospital Maitama", area: "Maitama", phone: "+2340000000003", latitude: 9.0882, longitude: 7.4977 },
      { id: "asokoro", ...PLACEHOLDER_V1, name: "Placeholder Hospital Asokoro", area: "Asokoro", phone: "+2340000000004", latitude: 9.0409, longitude: 7.5244 },
      { id: "gwarinpa", ...PLACEHOLDER_V1, name: "Placeholder Hospital Gwarinpa", area: "Gwarinpa", phone: "+2340000000005", latitude: 9.1093, longitude: 7.4086 },
      { id: "kubwa", ...PLACEHOLDER_V1, name: "Placeholder Hospital Kubwa", area: "Kubwa", phone: "+2340000000006", latitude: 9.1534, longitude: 7.3221 },
    ]
  : [];
