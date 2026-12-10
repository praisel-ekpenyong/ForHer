import { Outlet, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { AccountSettings } from "../account/AccountSettings.tsx";
import { Onboarding } from "../account/Onboarding.tsx";
import { AddCircleMember, ChangeCircleMember, FirstCircleMember } from "../circle/CircleMemberScreens.tsx";
import { SupportCircle } from "../circle/SupportCircle.tsx";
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
  component: () => <Onboarding mode="signUp" />,
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signin",
  component: () => <Onboarding mode="signIn" />,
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

const circleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/circle",
  component: SupportCircle,
});

const addMemberRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/circle/add",
  component: AddCircleMember,
});

const changeMemberRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/circle/$memberId",
  component: ChangeCircleMember,
});

// Where onboarding ends once her account is created (src/account/Onboarding.tsx).
const welcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/welcome",
  component: FirstCircleMember,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    homeRoute,
    comfortRoute,
    comfortSetupRoute,
    signUpRoute,
    signInRoute,
    accountRoute,
    mealsRoute,
    circleRoute,
    addMemberRoute,
    changeMemberRoute,
    welcomeRoute,
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
