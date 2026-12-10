import { PLACEHOLDERS_ALLOWED } from "../content/signOff.ts";

/**
 * The hidden device-test page (#33) is test-only. It rides the build's existing
 * "non-production content" switch — true in dev, the e2e build and PR
 * previews, false in production — so there is one source of truth and the
 * production build never serves it.
 */
export const DEVICE_TEST_ENABLED = PLACEHOLDERS_ALLOWED;
