import type { ContentItem } from "./content.ts";

// PLACEHOLDER list. These are not real hospitals and the numbers dial nowhere:
// the real list of Abuja hospitals with 24-hour emergency care, with checked
// phone numbers and coordinates, comes with clinician review (spec,
// "Further notes"). Coordinates are rough district centres.

export interface Hospital extends ContentItem {
  name: string;
  area: string;
  /** International format, as it goes into a `tel:` link. */
  phone: string;
  latitude: number;
  longitude: number;
}

const placeholder = { version: 1, signOff: { status: "placeholder" } } as const;

export const hospitals: readonly Hospital[] = [
  { id: "garki", ...placeholder, name: "Placeholder Hospital Garki", area: "Garki", phone: "+2340000000001", latitude: 9.0347, longitude: 7.4895 },
  { id: "wuse", ...placeholder, name: "Placeholder Hospital Wuse", area: "Wuse", phone: "+2340000000002", latitude: 9.0697, longitude: 7.4735 },
  { id: "maitama", ...placeholder, name: "Placeholder Hospital Maitama", area: "Maitama", phone: "+2340000000003", latitude: 9.0882, longitude: 7.4977 },
  { id: "asokoro", ...placeholder, name: "Placeholder Hospital Asokoro", area: "Asokoro", phone: "+2340000000004", latitude: 9.0409, longitude: 7.5244 },
  { id: "gwarinpa", ...placeholder, name: "Placeholder Hospital Gwarinpa", area: "Gwarinpa", phone: "+2340000000005", latitude: 9.1093, longitude: 7.4086 },
  { id: "kubwa", ...placeholder, name: "Placeholder Hospital Kubwa", area: "Kubwa", phone: "+2340000000006", latitude: 9.1534, longitude: 7.3221 },
];
