import { Outlet, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { ComfortMode } from "../comfort/ComfortMode.tsx";
import { ComfortSetup } from "../comfort/ComfortSetup.tsx";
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

export const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, comfortRoute, comfortSetupRoute]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
