const DEVICE_ID_KEY = "forher.deviceId";

/**
 * This phone's id for App Lock, made once and kept in local storage. It is
 * not a secret and alone unlocks nothing: the server only uses it to tell a
 * device it has seen (one that entered the PIN) from a new sign-in.
 */
export function getOrCreateDeviceId(
  storage: Pick<Storage, "getItem" | "setItem">,
  makeId: () => string = () => crypto.randomUUID(),
): string {
  const kept = storage.getItem(DEVICE_ID_KEY);
  if (kept) return kept;
  const made = makeId();
  storage.setItem(DEVICE_ID_KEY, made);
  return made;
}
