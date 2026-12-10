import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { systemClock } from "./clock/clock.ts";
import { browserDispatch } from "./dispatch/dispatch.ts";
import { PILOT_FEATURES } from "./plus/features.ts";
import { createE2EServices } from "./app/e2e-seams.ts";
import { router } from "./app/router.tsx";
import { ServicesProvider, type AppServices } from "./app/services.tsx";
import { AppLockProvider } from "./lock/AppLock.tsx";
import { startSync } from "./sync/background.ts";
import "./i18n/i18n.ts";
import "./index.css";

// `import.meta.env.MODE` is a build-time constant, so the e2e seams are dropped
// from production builds.
const services: AppServices =
  import.meta.env.MODE === "e2e"
    ? createE2EServices()
    : { clock: systemClock, dispatch: browserDispatch, features: PILOT_FEATURES };

startSync();

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <AppLockProvider>
        <RouterProvider router={router} />
      </AppLockProvider>
    </ServicesProvider>
  </StrictMode>,
);
