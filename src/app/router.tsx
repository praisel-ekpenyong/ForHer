import { Outlet, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { ComfortMode } from "../comfort/ComfortMode.tsx";
import { ComfortSetup } from "../comfort/ComfortSetup.tsx";
import { DeviceTest } from "../device-test/DeviceTest.tsx";
import { DEVICE_TEST_ENABLED } from "../device-test/enabled.ts";
import { Home } from "../home/Home.tsx";

const rootRoute = createRootRoute({ component: Outlet });

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: Home,
});

// Opened by the manifest shortcut, so the path must match vite.config.ts.
const comfortRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/comfort",
  component: ComfortMode,
});

const comfortSetupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/comfort/setup",
  component: ComfortSetup,
});

// Hidden device-test route (#33): never linked from the app, and dropped from
// the production build entirely. The conditional keeps its code out of
// production, not just its route.
const deviceTestRoutes = DEVICE_TEST_ENABLED
  ? [
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/device-test",
        component: DeviceTest,
      }),
    ]
  : [];

export const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, comfortRoute, comfortSetupRoute, ...deviceTestRoutes]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
