/** Where she is, from the browser's location (only if she allowed it during setup). */
export interface Position {
  latitude: number;
  longitude: number;
}

/** Techniques she marked helpful come first; otherwise the usual order is kept. */
export function helpfulFirst<T extends { id: string }>(items: readonly T[], helpful: ReadonlySet<string>): T[] {
  return [...items.filter((item) => helpful.has(item.id)), ...items.filter((item) => !helpful.has(item.id))];
}

/** Nearest first when her location is known; otherwise the usual order. */
export function byDistanceFrom<T extends Position>(places: readonly T[], here: Position | null): T[] {
  if (!here) return [...places];
  return places
    .map((place) => ({ place, km: distanceKm(here, place) }))
    .sort((a, b) => a.km - b.km)
    .map(({ place }) => place);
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
