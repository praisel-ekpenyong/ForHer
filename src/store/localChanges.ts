/** Fires after each change she makes to anything that syncs, so sync can push it (src/sync/background.ts). */
export const localChanges = new EventTarget();

/**
 * When a change she makes now counts as made: `now`, but always later than the
 * version this phone holds (`storedUpdatedAt`), even if this phone's clock runs
 * behind the phone that made that version. She changed what she saw, so her
 * change must win (the server keeps the most recent edit).
 */
export function editTime(now: Date, storedUpdatedAt: string | undefined): string {
  return new Date(Math.max(now.getTime(), Date.parse(storedUpdatedAt ?? "") + 1 || 0)).toISOString();
}
