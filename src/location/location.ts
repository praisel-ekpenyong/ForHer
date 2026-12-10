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

/** Her location if she already allowed it; never shows a prompt. */
export async function positionIfAllowed(): Promise<Position | null> {
  if (!("geolocation" in navigator) || !("permissions" in navigator)) return null;
  try {
    const permission = await navigator.permissions.query({ name: "geolocation" });
    return permission.state === "granted" ? await readPosition() : null;
  } catch {
    return null;
  }
}
