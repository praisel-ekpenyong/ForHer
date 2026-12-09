/// <reference lib="webworker" />
// FORHER's own service worker (not a generated one), so Web Push can be added
// later. Precaches the app shell so it opens offline after the first visit.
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
