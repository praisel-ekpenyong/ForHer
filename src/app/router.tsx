import { Outlet, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { AccountSettings } from "../account/AccountSettings.tsx";
import { GOOGLE_RETURN_PATH } from "../account/google.ts";
import { Onboarding } from "../account/Onboarding.tsx";
import { AddCircleMember, ChangeCircleMember, FirstCircleMember } from "../circle/CircleMemberScreens.tsx";
import { SupportCircle } from "../circle/SupportCircle.tsx";
import { ComfortMode } from "../comfort/ComfortMode.tsx";
import { ComfortSetup } from "../comfort/ComfortSetup.tsx";
import { Home } from "../home/Home.tsx";
import { ProtectedLayout } from "../lock/ProtectedLayout.tsx";
import { MealsAndEssentials } from "../meals/MealsAndEssentials.tsx";

const rootRoute = createRootRoute({ component: Outlet });

// App Lock (ADR-0009): every screen sits under this unless it is one of the
// PUBLIC_PATHS below. Comfort Mode and onboarding never need her PIN.
const protectedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "protected",
  component: ProtectedLayout,
});

// Public ---------------------------------------------------------------------

// Opened by the manifest shortcut, so the path must match vite.config.ts.
const comfortRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/comfort",
  component: ComfortMode,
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

// Protected ------------------------------------------------------------------

const homeRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/",
  component: Home,
});

const comfortSetupRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/comfort/setup",
  component: ComfortSetup,
});

const accountRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/account",
  component: AccountSettings,
});

const mealsRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/meals",
  component: MealsAndEssentials,
});

const circleRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/circle",
  component: SupportCircle,
});

const addMemberRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/circle/add",
  component: AddCircleMember,
});

const changeMemberRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/circle/$memberId",
  component: ChangeCircleMember,
});

// Where onboarding ends once her account is created (src/account/Onboarding.tsx).
const welcomeRoute = createRoute({
  getParentRoute: () => protectedRoute,
  path: "/welcome",
  component: FirstCircleMember,
});

/**
 * The only screens that open without App Lock: Comfort Mode and onboarding.
 * The Acknowledgement page (#12) joins them. routes.test.ts checks that
 * every other route is protected.
 */
export const PUBLIC_PATHS: readonly string[] = ["/comfort", "/signup", "/signin", GOOGLE_RETURN_PATH, "/finish"];

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    comfortRoute,
    signUpRoute,
    signInRoute,
    googleReturnRoute,
    finishRoute,
    protectedRoute.addChildren([
      homeRoute,
      comfortSetupRoute,
      accountRoute,
      mealsRoute,
      circleRoute,
      addMemberRoute,
      changeMemberRoute,
      welcomeRoute,
    ]),
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
