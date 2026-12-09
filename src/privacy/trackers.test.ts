import { describe, expect, it } from "vitest";
import { findTrackers } from "./trackers.ts";

describe("findTrackers", () => {
  it("flags an analytics SDK anywhere in the installed packages", () => {
    const findings = findTrackers({
      packages: ["react", "mixpanel-browser", "zod"],
      bundleFiles: [],
    });

    expect(findings).toEqual(['package "mixpanel-browser"']);
  });

  it.each([
    "@segment/analytics-next",
    "@amplitude/analytics-browser",
    "@firebase/analytics",
    "react-ga4",
    "react-facebook-pixel",
    "appsflyer-web-sdk",
    "posthog-js",
    "@sentry/browser",
  ])("flags %s", (name) => {
    expect(findTrackers({ packages: [name], bundleFiles: [] })).toEqual([
      `package "${name}"`,
    ]);
  });

  it("leaves the app's own stack alone", () => {
    const findings = findTrackers({
      packages: [
        "@supabase/supabase-js",
        "@tanstack/react-router",
        "dexie",
        "firebase-tools-not-installed-but-similar",
        "workbox-precaching",
      ],
      bundleFiles: [],
    });

    expect(findings).toEqual([]);
  });

  it("flags a built file that would contact a tracking host", () => {
    const findings = findTrackers({
      packages: [],
      bundleFiles: [
        { path: "assets/index-abc.js", text: 'fetch("https://api.supabase.co")' },
        {
          path: "index.html",
          text: '<script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>',
        },
      ],
    });

    expect(findings).toEqual(['index.html contacts "googletagmanager.com"']);
  });
});
