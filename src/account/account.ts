import type { AuthError, PostgrestError, Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { backend, backendConfigured } from "../backend/backend.ts";
import type { CalendarDate } from "./age.ts";
import { CONSENT_VERSION } from "./consent.ts";

/**
 * Her account on the server: signing in with a one-time email code (issue #3),
 * and her Profile. Every screen goes through here, never to Supabase directly.
 */

export type Failure =
  | "offline"
  | "wrong-code"
  | "too-many-tries"
  | "under-18"
  | "invalid-date"
  | "google-cancelled"
  | "unknown";
export type Outcome = { ok: true } | { ok: false; failure: Failure };

const ok: Outcome = { ok: true };
const failed = (failure: Failure) => ({ ok: false, failure }) as const;

/** Asked for a code with `newAccount: false` for an email that has no account. */
function isNoAccount(error: AuthError): boolean {
  return error.code === "otp_disabled" || error.code === "signup_disabled" || error.code === "user_not_found";
}

function authFailure(error: AuthError): Failure {
  if (error.name === "AuthRetryableFetchError" || error.status === 0) return "offline";
  if (error.status === 429 || error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
    return "too-many-tries";
  }
  if (error.code === "otp_expired" || error.status === 403 || error.status === 401) return "wrong-code";
  return "unknown";
}

function databaseFailure(error: PostgrestError): Failure {
  if (error.hint === "under_18") return "under-18";
  if (error.hint === "invalid_date_of_birth") return "invalid-date";
  if (error.message.includes("Failed to fetch") || error.code === "") return "offline";
  return "unknown";
}

/**
 * Emails her a one-time code. Only sign-up passes `newAccount: true`, and it
 * asks her age first, so the server never holds an account (even just an
 * email) for someone the app has turned away as under 18. Signing in never
 * creates one.
 *
 * Signing in answers the same whether or not the email has an account, so
 * nobody can type her email to find out she uses ForHer. With no account, no
 * email is sent and any code typed is refused as wrong.
 */
export async function sendSignInCode(email: string, options: { newAccount: boolean }): Promise<Outcome> {
  const { error } = await backend().auth.signInWithOtp({ email, options: { shouldCreateUser: options.newAccount } });
  if (!error || (!options.newAccount && isNoAccount(error))) return ok;
  return failed(authFailure(error));
}

/** Where Google sends her back to (src/app/router.tsx). */
export const GOOGLE_RETURN_PATH = "/auth/google";

/**
 * Sends her to Google to sign in (issue #4). The page leaves, so this only
 * returns if it couldn't start. Google sees only the sign-in (ADR-0005).
 *
 * Unlike `sendSignInCode`, the server creates an account for anyone Google
 * signs in, so sign-up asks her age before she goes, and anyone turned away
 * afterwards has that account deleted (`deleteUnfinishedAccountAndSignOut`). The same email
 * reaches the same account whether she uses Google or a code.
 */
export async function continueWithGoogle(): Promise<Outcome> {
  const { error } = await backend().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}${GOOGLE_RETURN_PATH}` },
  });
  return error ? failed(authFailure(error)) : ok;
}

/**
 * Whether she came back from Google signed in. The client reads her session
 * from the address. Anything but a session, other than being offline, means
 * Google didn't finish: she stopped, or Google refused.
 */
export async function returnFromGoogle(): Promise<Outcome> {
  const { data, error } = await backend().auth.getSession();
  if (data.session) return ok;
  return failed(error && authFailure(error) === "offline" ? "offline" : "google-cancelled");
}

/** Signs her in on this phone with the code from her email. */
export async function verifySignInCode(email: string, code: string): Promise<Outcome> {
  const { error } = await backend().auth.verifyOtp({ email, token: code, type: "email" });
  return error ? failed(authFailure(error)) : ok;
}

export interface Profile {
  displayName: string;
}

/** Her Profile, or null if she hasn't finished signing up. Undefined if it couldn't be read. */
export async function loadProfile(): Promise<Profile | null | undefined> {
  const { data, error } = await backend().from("profiles").select("display_name").maybeSingle<{ display_name: string }>();
  if (error) return undefined;
  return data ? { displayName: data.display_name } : null;
}

export type SignupOutcome = { ok: true; created: boolean } | { ok: false; failure: Failure };

/**
 * Creates her Profile. The server checks her age again from `dateOfBirth`
 * and keeps only the year (supabase/migrations, `complete_signup`).
 * `created` is false when she already had a Profile, which is left unchanged.
 */
export async function completeSignup(details: { displayName: string; dateOfBirth: CalendarDate }): Promise<SignupOutcome> {
  const result = await backend().rpc("complete_signup", {
    name: details.displayName,
    born_on: details.dateOfBirth,
    consent: CONSENT_VERSION,
  });
  if (result.error) return failed(databaseFailure(result.error));
  const created: unknown = result.data;
  return { ok: true, created: created === true };
}

/** Changes the name Circle Members see. */
export async function changeDisplayName(displayName: string): Promise<Outcome> {
  const session = await currentSession();
  if (!session) return failed("unknown");
  const { data, error } = await backend()
    .from("profiles")
    .update({ display_name: displayName })
    .eq("user_id", session.user.id)
    .select("user_id");
  if (error) return failed(databaseFailure(error));
  return data.length === 1 ? ok : failed("unknown");
}

export async function signOut(): Promise<void> {
  await backend().auth.signOut();
}

/**
 * For someone turned away as under 18 after she signed in: deletes her
 * account if she has no Profile (supabase/migrations,
 * `delete_unfinished_account`), then signs her out on this phone. Returns
 * whether the account is gone, so the app can say so honestly.
 */
export async function deleteUnfinishedAccountAndSignOut(): Promise<boolean> {
  let deleted = false;
  try {
    const result = await backend().rpc("delete_unfinished_account");
    const answer: unknown = result.data;
    deleted = !result.error && answer === true;
  } catch {
    // Offline: the account stays, and she is told so.
  }
  // Only this phone: if the account is gone, its sessions went with it.
  await backend().auth.signOut({ scope: "local" });
  return deleted;
}

async function currentSession(): Promise<Session | null> {
  return (await backend().auth.getSession()).data.session;
}

/**
 * Whether she is signed in on this phone: undefined while checking, and
 * always false in a build without a backend.
 */
export function useSignedIn(): boolean | undefined {
  const [signedIn, setSignedIn] = useState<boolean | undefined>(backendConfigured ? undefined : false);
  useEffect(() => {
    if (!backendConfigured) return;
    const auth = backend().auth;
    void auth.getSession().then(({ data }) => { setSignedIn(data.session !== null); });
    const { data } = auth.onAuthStateChange((_event, session) => { setSignedIn(session !== null); });
    return () => { data.subscription.unsubscribe(); };
  }, []);
  return signedIn;
}
