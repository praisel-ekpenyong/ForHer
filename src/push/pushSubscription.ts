import type { PushSubscriptionRecord } from "../cycle/periodPrep.ts";

/**
 * Turning Period Prep notifications on and off on this phone (issue #16).
 *
 * The permission prompt belongs in a calm setup moment — the toggle in
 * Account Settings — never in Comfort Mode. Two boundaries are injected so
 * tests (and the e2e build) can fake them: `PushRegistrar` is this browser's
 * notification/subscription machinery, `PeriodPrepStore` is the server row
 * and her Profile setting. The real ones are `browserPushRegistrar` below
 * and `supabasePeriodPrepStore` in supabasePushStore.ts.
 *
 * Order matters, and both directions clean up after a failure:
 * - On: permission → subscribe → store the subscription → set
 *   `period_prep_on`. If storing or setting fails, the browser subscription
 *   is undone (and the stored row removed when the setting failed), so she
 *   never believes notifications are on when the server cannot reach her.
 * - Off: clear `period_prep_on` first, so the daily job stops even if
 *   removing this phone's subscription then fails; the stale row is
 *   harmless because the job checks the setting.
 */
export type { PushSubscriptionRecord };

export type PeriodPrepFailure = "permission-denied" | "unsupported" | "offline" | "unknown";
export type PeriodPrepOutcome = { ok: true } | { ok: false; failure: PeriodPrepFailure };

/** This browser's push machinery: asking, subscribing and unsubscribing. */
export interface PushRegistrar {
  /** Whether she granted notification permission. */
  requestPermission(): Promise<boolean>;
  /** Subscribes this browser with the VAPID public key. Throws when push is unavailable. */
  subscribe(vapidPublicKey: string): Promise<PushSubscriptionRecord>;
  /** Drops this browser's subscription, if it has one. Best effort. */
  unsubscribe(): Promise<void>;
  /** The endpoint this browser is subscribed with, or null when it is not. */
  currentEndpoint(): Promise<string | null>;
}

/** The server side: her stored subscription and her Period Prep setting. Each method answers whether it worked. */
export interface PeriodPrepStore {
  saveSubscription(subscription: PushSubscriptionRecord): Promise<boolean>;
  deleteSubscription(endpoint: string): Promise<boolean>;
  setPeriodPrepOn(on: boolean): Promise<boolean>;
}

/** Turns Period Prep on. `vapidPublicKey` is the public key from the build environment (VITE_VAPID_PUBLIC_KEY): without one there is nothing to subscribe with. */
export async function enablePeriodPrep(input: {
  registrar: PushRegistrar;
  store: PeriodPrepStore;
  vapidPublicKey: string | undefined;
}): Promise<PeriodPrepOutcome> {
  if (!input.vapidPublicKey) return { ok: false, failure: "unsupported" };

  let granted: boolean;
  try {
    granted = await input.registrar.requestPermission();
  } catch {
    return { ok: false, failure: "unknown" };
  }
  if (!granted) return { ok: false, failure: "permission-denied" };

  let subscription: PushSubscriptionRecord;
  try {
    subscription = await input.registrar.subscribe(input.vapidPublicKey);
  } catch {
    return { ok: false, failure: "unsupported" };
  }

  if (!(await input.store.saveSubscription(subscription))) {
    await input.registrar.unsubscribe().catch(() => undefined);
    return { ok: false, failure: "offline" };
  }
  if (!(await input.store.setPeriodPrepOn(true))) {
    await input.store.deleteSubscription(subscription.endpoint).catch(() => undefined);
    await input.registrar.unsubscribe().catch(() => undefined);
    return { ok: false, failure: "offline" };
  }
  return { ok: true };
}

/** Turns Period Prep off: the setting first, then this phone's subscription. */
export async function disablePeriodPrep(input: {
  registrar: PushRegistrar;
  store: PeriodPrepStore;
}): Promise<PeriodPrepOutcome> {
  if (!(await input.store.setPeriodPrepOn(false))) {
    return { ok: false, failure: "offline" };
  }
  const endpoint = await input.registrar.currentEndpoint().catch(() => null);
  if (endpoint !== null) {
    await input.store.deleteSubscription(endpoint).catch(() => undefined);
  }
  await input.registrar.unsubscribe().catch(() => undefined);
  return { ok: true };
}

/** A base64url key (the VAPID public key's usual form) as bytes. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replaceAll("-", "+").replaceAll("_", "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

function base64UrlEncode(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let raw = "";
  for (const byte of view) raw += String.fromCharCode(byte);
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/**
 * The real registrar, using the browser's Notification and Push APIs. The
 * service worker registration is the app's own (src/sw.ts, which handles
 * `push` and `notificationclick`). Methods throw when the browser has no
 * push support, which `enablePeriodPrep` reports as "unsupported".
 */
export const browserPushRegistrar: PushRegistrar = {
  async requestPermission() {
    if (typeof Notification === "undefined") return false;
    if (Notification.permission === "granted") return true;
    if (Notification.permission === "denied") return false;
    return (await Notification.requestPermission()) === "granted";
  },

  async subscribe(vapidPublicKey) {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
    const p256dh = subscription.getKey("p256dh");
    const auth = subscription.getKey("auth");
    if (!p256dh || !auth) throw new Error("Push subscription is missing its keys");
    return {
      endpoint: subscription.endpoint,
      keys: { p256dh: base64UrlEncode(p256dh), auth: base64UrlEncode(auth) },
    };
  },

  async unsubscribe() {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    await subscription?.unsubscribe();
  },

  async currentEndpoint() {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    return subscription?.endpoint ?? null;
  },
};
