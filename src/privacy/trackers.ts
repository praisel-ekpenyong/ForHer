/**
 * No advertising, analytics or attribution SDK is ever added to FORHER
 * (ADR-0005). This finds them by package name in the installed dependency
 * tree, and by the hosts they report to in the built app.
 */

/**
 * Exact package names, or prefixes ending in "/" for whole npm scopes.
 * Error and session-replay services are here too: ADR-0005 allows no data
 * processor beyond Supabase and the sign-in email provider.
 */
const TRACKER_PACKAGES = [
  "@amplitude/",
  "amplitude-js",
  "@firebase/analytics",
  "@segment/",
  "@sentry/",
  "@datadog/",
  "@bugsnag/",
  "@growthbook/",
  "appsflyer-web-sdk",
  "branch-sdk",
  "mixpanel",
  "mixpanel-browser",
  "posthog-js",
  "react-facebook-pixel",
  "react-ga",
  "react-ga4",
  "react-gtm-module",
  "@hotjar/",
  "@microsoft/clarity",
  "logrocket",
  "plausible-tracker",
];

const TRACKER_HOSTS = [
  "google-analytics.com",
  "googletagmanager.com",
  "doubleclick.net",
  "googlesyndication.com",
  "connect.facebook.net",
  "segment.io",
  "segment.com",
  "mixpanel.com",
  "amplitude.com",
  "appsflyer.com",
  "adjust.com",
  "branch.io",
  "hotjar.com",
  "clarity.ms",
  "posthog.com",
  "plausible.io",
  "sentry.io",
  "logrocket.io",
];

function isTrackerPackage(name: string): boolean {
  return TRACKER_PACKAGES.some((tracker) =>
    tracker.endsWith("/") ? name.startsWith(tracker) : name === tracker,
  );
}

export interface BundleFile {
  path: string;
  text: string;
}

export function findTrackers(input: {
  packages: readonly string[];
  bundleFiles: readonly BundleFile[];
}): string[] {
  const packageFindings = input.packages
    .filter(isTrackerPackage)
    .map((name) => `package "${name}"`);
  const bundleFindings = input.bundleFiles.flatMap((file) =>
    TRACKER_HOSTS.filter((host) => file.text.includes(host)).map(
      (host) => `${file.path} contacts "${host}"`,
    ),
  );
  return [...packageFindings, ...bundleFindings];
}
