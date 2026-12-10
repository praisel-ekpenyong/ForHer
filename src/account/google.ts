import { backend, serverReachable } from "../backend/backend.ts";
import { authFailure, failed, ok, type Outcome } from "./account.ts";
import { forgetPendingSignup, keepPendingSignup, takePendingSignup, type PendingSignup } from "./pendingSignup.ts";

/**
 * Signing up and in with Google (issue #4): leaving for Google and coming
 * back. Google sees only the sign-in (ADR-0005).
 *
 * Unlike `sendSignInCode`, the server creates an account for anyone Google
 * signs in, so sign-up asks her age before she goes. An account without a
 * Profile can't hold anything of hers, is deleted at once if she turns out to
 * be under 18, and is deleted after a day if she never finishes
 * (supabase/migrations). The same email reaches the same account whether she
 * uses Google or a code.
 */

/** Whether this build offers Google: only once the server is set up for it (README). */
export const googleOffered = import.meta.env.VITE_GOOGLE_SIGN_IN === "true";

/** Where Google sends her back to (src/app/router.tsx). */
export const GOOGLE_RETURN_PATH = "/auth/google";

/**
 * Sends her to Google. `answers` are her sign-up answers, or null when she is
 * signing in, which forgets any from an earlier sign-up she left, so they are
 * never saved without her going through the steps on this visit.
 *
 * The page leaves, so this only returns if it couldn't start. The server is
 * checked first: leaving without a connection would strand her on the
 * browser's error page.
 */
export async function leaveForGoogle(answers: PendingSignup | null): Promise<Outcome> {
  forgetPendingSignup(sessionStorage);
  if (!(await serverReachable())) return failed("offline");
  if (answers) keepPendingSignup(sessionStorage, answers);
  const { error } = await backend().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}${GOOGLE_RETURN_PATH}` },
  });
  if (!error) return ok;
  forgetPendingSignup(sessionStorage);
  return failed(authFailure(error));
}

export type Arrival =
  /** Signed in. `answers` is null unless she was signing up. */
  | { ok: true; answers: PendingSignup | null }
  /** The connection dropped. Her answers are kept: loading the page again retries. */
  | { ok: false; failure: "offline" }
  /** She stopped at Google, or Google refused. */
  | { ok: false; failure: "google-cancelled"; signingUp: boolean };

/**
 * What came of her visit to Google. The client reads the address as it
 * starts; its answer matters even when she already had a session on this
 * phone, which a failed visit leaves in place.
 */
export async function arriveFromGoogle(): Promise<Arrival> {
  const auth = backend().auth;
  const { error } = await auth.initialize();
  if (error && authFailure(error) === "offline") return { ok: false, failure: "offline" };
  const signedIn = !error && (await auth.getSession()).data.session !== null;
  const answers = takePendingSignup(sessionStorage);
  return signedIn ? { ok: true, answers } : { ok: false, failure: "google-cancelled", signingUp: answers !== null };
}
