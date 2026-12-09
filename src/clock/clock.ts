/**
 * Where the app gets "now". Everything time-dependent (Period Window, Period
 * Prep, "On it" link expiry) asks a Clock instead of calling `new Date()`, so
 * tests can control time.
 */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

export interface Duration {
  days?: number;
  hours?: number;
  minutes?: number;
}

export interface ControllableClock extends Clock {
  set(moment: Date): void;
  advanceBy(duration: Duration): void;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function createControllableClock(start: Date): ControllableClock {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    set: (moment) => {
      current = moment.getTime();
    },
    advanceBy: ({ days = 0, hours = 0, minutes = 0 }) => {
      current += days * DAY_MS + hours * HOUR_MS + minutes * MINUTE_MS;
    },
  };
}
