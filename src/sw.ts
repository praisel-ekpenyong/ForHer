/// <reference lib="webworker" />
// ForHer's own service worker (not a generated one), so Period Prep Web
// Push (issue #16) handlers live here. Precaches the app shell so it opens
// offline after the first visit.
import { clientsClaim } from "workbox-core";
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: (string | PrecacheEntry)[];
};

void self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Every in-app route is the same single-page shell.
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));

// Period Prep Web Push (issue #16). The payload is the discreet
// notification from src/cycle/periodPrep.ts: {title, body, url}. Nothing
// here reads her data — the worker only shows what the server sent and,
// when she taps it, opens Period Prep (focusing an open window if there
// is one).
interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
}

function pushPayload(data: PushEvent["data"]): PushPayload {
  try {
    return (data?.json() ?? {}) as PushPayload;
  } catch {
    return {};
  }
}

self.addEventListener("push", (event) => {
  const payload = pushPayload(event.data);
  const title = payload.title ?? "ForHer";
  const body = payload.body ?? "Your Comfort Mode is ready. Take a look when you can.";
  const url = payload.url ?? "/period-prep";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/pwa-192x192.png",
      badge: "/pwa-192x192.png",
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | undefined)?.url ?? "/period-prep";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    }),
  );
});
