/** Where she is, from the phone's location. */
export interface Position {
  latitude: number;
  longitude: number;
}

/**
 * The only code that reads the phone's location (lint enforces this). Asking
 * can show a permission prompt, and a prompt must never come up while she is
 * in pain, so asking happens only during setup (spec, story 69).
 */

// Short timeout: setup waits on this answer. Comfort Mode waits even less (ComfortMode.tsx).
const READ_OPTIONS: PositionOptions = { timeout: 3_000, maximumAge: 30 * 60_000 };

function readPosition(): Promise<Position | null> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { resolve({ latitude: coords.latitude, longitude: coords.longitude }); },
      () => { resolve(null); },
      READ_OPTIONS,
    );
  });
}

/** Asks for her location, which may show the browser's prompt. Setup screens only. */
export function askForPosition(): Promise<Position | null> {
  if (!("geolocation" in navigator)) return Promise.resolve(null);
  return readPosition();
}

/**
 * Whether she has allowed location, as far as the browser will say without
 * prompting. "unknown" covers every case where it cannot say: the permission
 * lapsed back to "prompt" (Safari can grant location per session), there is
 * no Permissions API (Safari before 16), asking about it fails, or the phone
 * has no location at all. Reading the position in those cases could put a
 * prompt in front of her mid-crisis, so Comfort Mode sorts by the place
 * remembered from setup instead — unless she denied, which is honoured.
 */
export type LocationPermission = "granted" | "denied" | "unknown";

/** Her location permission, looked up without reading her location or prompting. */
export async function locationPermission(): Promise<LocationPermission> {
  if (!("geolocation" in navigator) || !("permissions" in navigator)) return "unknown";
  try {
    const permission = await navigator.permissions.query({ name: "geolocation" });
    return permission.state === "granted" || permission.state === "denied" ? permission.state : "unknown";
  } catch {
    return "unknown";
  }
}

/** Her location if she already allowed it; never shows a prompt. */
export async function positionIfAllowed(): Promise<Position | null> {
  return (await locationPermission()) === "granted" ? readPosition() : null;
}
