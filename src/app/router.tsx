import { Outlet, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { AccountSettings } from "../account/AccountSettings.tsx";
import { GOOGLE_RETURN_PATH } from "../account/google.ts";
import { Onboarding } from "../account/Onboarding.tsx";
import { ComfortMode } from "../comfort/ComfortMode.tsx";
import { ComfortSetup } from "../comfort/ComfortSetup.tsx";
import { Home } from "../home/Home.tsx";
import { MealsAndEssentials } from "../meals/MealsAndEssentials.tsx";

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

const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signup",
  component: () => <Onboarding entry="signUp" />,
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signin",
  component: () => <Onboarding entry="signIn" />,
});

// Google sends her back here (issue #4). The address carries her session.
const googleReturnRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: GOOGLE_RETURN_PATH,
  component: () => <Onboarding entry="googleReturn" />,
});

// For someone signed in who left before finishing sign-up.
const finishRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/finish",
  component: () => <Onboarding entry="finish" />,
});

const accountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/account",
  component: AccountSettings,
});

const mealsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/meals",
  component: MealsAndEssentials,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, comfortRoute, comfortSetupRoute, signUpRoute, signInRoute, googleReturnRoute, finishRoute, accountRoute, mealsRoute]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
