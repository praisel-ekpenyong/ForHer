/**
 * The hidden device-test page (#33) is test-only. It ships wherever this build
 * already allows non-production content — local dev, the e2e build and PR
 * previews — and never in the production build, which sets none of these.
 */
export const DEVICE_TEST_ENABLED =
  import.meta.env.DEV ||
  import.meta.env.MODE === "e2e" ||
  import.meta.env.VITE_ALLOW_PLACEHOLDERS === "true";
