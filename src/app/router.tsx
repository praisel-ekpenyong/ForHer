import { Outlet, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { AccountSettings } from "../account/AccountSettings.tsx";
import { SupportAdmin } from "../admin/SupportAdmin.tsx";
import { AcknowledgementPage } from "../acknowledgement/AcknowledgementPage.tsx";
import { AppLockGate, AppLockProvider } from "../applock/AppLock.tsx";
import { GOOGLE_RETURN_PATH } from "../account/google.ts";
import { Onboarding } from "../account/Onboarding.tsx";
import { AddCircleMember, ChangeCircleMember, FirstCircleMember } from "../circle/CircleMemberScreens.tsx";
import { SupportCircle } from "../circle/SupportCircle.tsx";
import { ComfortMode } from "../comfort/ComfortMode.tsx";
import { ComfortSetup } from "../comfort/ComfortSetup.tsx";
import { Home } from "../home/Home.tsx";
import { PeriodCalendar } from "../logs/PeriodCalendar.tsx";
import { MealsAndEssentials } from "../meals/MealsAndEssentials.tsx";
import { PeriodPrepScreen } from "../period-prep/PeriodPrepScreen.tsx";
import { PlusScreen } from "../plus/PlusScreen.tsx";

function AppRoot() {
  return (
    <AppLockProvider>
      <AppLockGate>
        <Outlet />
      </AppLockGate>
    </AppLockProvider>
  );
}

const rootRoute = createRootRoute({ component: AppRoot });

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

// Pilot support staff only (issue #19). The screen asks the server whether
// this account is staff; the RPCs behind it refuse everyone else.
const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin",
  component: SupportAdmin,
});

const calendarRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/calendar",
  component: PeriodCalendar,
});

// Opened by the Period Prep notification (issue #16, src/sw.ts), and
// linked from Home so she can reach it herself too.
const periodPrepRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/period-prep",
  component: PeriodPrepScreen,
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

// The public "On it" page a Circle Member opens from a Support Request
// message (issue #12) — the link issue #11 sends. No account, no App Lock:
// AppLock exempts /on-it/* alongside /acknowledgement/*.
const acknowledgementRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/on-it/$token",
  component: AcknowledgementPage,
});

// ForHer Plus in the pilot (issue #20): what Plus would include and its
// planned price, with an interest tap that records a pilot event. All
// features stay unlocked and nothing is charged (ADR-0004).
const plusRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/plus",
  component: PlusScreen,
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
    googleReturnRoute,
    finishRoute,
    accountRoute,
    adminRoute,
    calendarRoute,
    periodPrepRoute,
    mealsRoute,
    circleRoute,
    addMemberRoute,
    changeMemberRoute,
    welcomeRoute,
    acknowledgementRoute,
    plusRoute,
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
