import type { Position } from "../location/location.ts";

/** Techniques she marked helpful come first; otherwise the usual order is kept. */
export function helpfulFirst<T extends { id: string }>(items: readonly T[], helpful: ReadonlySet<string>): T[] {
  return [...items.filter((item) => helpful.has(item.id)), ...items.filter((item) => !helpful.has(item.id))];
}

/**
 * The ids she uses most come first; ties (and kinds never used) keep the
 * usual order. Used for Support Request kinds (issue #11): the help she
 * usually needs is quickest to reach.
 */
export function mostUsedFirst<T extends string>(ids: readonly T[], uses: ReadonlyMap<string, number>): T[] {
  return ids
    .map((id, index) => ({ id, index, count: uses.get(id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .map(({ id }) => id);
}

/** Nearest first when her location is known; otherwise the usual order. */
export function byDistanceFrom<T extends Position>(places: readonly T[], here: Position | null): T[] {
  if (!here) return [...places];
  return places
    .map((place) => ({ place, km: distanceKm(here, place) }))
    .sort((a, b) => a.km - b.km)
    .map(({ place }) => place);
}

/** Her saved clinic, as known when the hospital list showed and as known now. */
export interface ClinicSoFar<P> {
  whenShown: P | null;
  now: P | null;
}

/**
 * Who she can call, in the order shown: her saved clinic first, then the
 * hospitals. A clinic that loads after the list showed goes last, so nothing
 * she is looking at moves; it is first again next time.
 */
export function placesToCall<P>(hospitals: readonly P[], clinic: ClinicSoFar<P>): P[] {
  if (clinic.whenShown) return [clinic.whenShown, ...hospitals];
  return clinic.now ? [...hospitals, clinic.now] : [...hospitals];
}

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle (haversine) distance. */
function distanceKm(a: Position, b: Position): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}
