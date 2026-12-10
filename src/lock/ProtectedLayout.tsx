import { Outlet } from "@tanstack/react-router";
import { useAppLock } from "./AppLock.tsx";
import { LockScreen } from "./LockScreen.tsx";

/**
 * Every screen except Comfort Mode and onboarding sits under this (ADR-0009).
 * While locked, the screen asked for is not mounted at all, so nothing it
 * would read from this phone or the server is loaded or shown.
 */
export function ProtectedLayout() {
  const { state } = useAppLock();
  return state.kind === "open" ? <Outlet /> : <LockScreen state={state} />;
}
