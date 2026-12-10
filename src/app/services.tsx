import { createContext, use, type ReactNode } from "react";
import type { Clock } from "../clock/clock.ts";
import type { Dispatch } from "../dispatch/dispatch.ts";
import type { Features } from "../plus/features.ts";
import type { PushRegistrar } from "../push/pushSubscription.ts";

/** The app's boundaries with time and the outside world, swapped out in tests. */
export interface AppServices {
  clock: Clock;
  dispatch: Dispatch;
  features: Features;
  /** This browser's push machinery for Period Prep (issue #16); faked in the e2e build, so enabling notifications needs no real push service. */
  pushRegistrar: PushRegistrar;
}

const ServicesContext = createContext<AppServices | null>(null);

export function ServicesProvider(props: { services: AppServices; children: ReactNode }) {
  return <ServicesContext value={props.services}>{props.children}</ServicesContext>;
}

function useServices(): AppServices {
  const services = use(ServicesContext);
  if (!services) throw new Error("useServices needs a ServicesProvider above it");
  return services;
}

export const useClock = (): Clock => useServices().clock;
export const useDispatch = (): Dispatch => useServices().dispatch;
export const useFeatures = (): Features => useServices().features;
export const usePushRegistrar = (): PushRegistrar => useServices().pushRegistrar;
