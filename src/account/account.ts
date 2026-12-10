import type { AuthError, PostgrestError, Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { backend, backendConfigured } from "../backend/backend.ts";
import { requestSync } from "../sync/background.ts";
import type { CalendarDate } from "./age.ts";
import { CONSENT_VERSION } from "./consent.ts";
import type { CycleInfo } from "./cycleInfo.ts";
import { forgetDeletionCredential } from "./quickWipe.ts";
import { realQuickWipeDeps } from "./supabaseQuickWipeServer.ts";

/**
 * Her account on the server: signing in with a one-time email code (issue #3;
 * Google is in google.ts), her Profile, and deleting an unfinished account.
 * Screens go through these, never to Supabase directly.
 */

export type Failure =
  | "offline"
  | "wrong-code"
  | "too-many-tries"
  | "under-18"
  | "invalid-date"
  | "invalid-period"
  | "google-cancelled"
  | "unknown";
export type Outcome = { ok: true } | { ok: false; failure: Failure };

export const ok: Outcome = { ok: true };
export const failed = (failure: Failure) => ({ ok: false, failure }) as const;

/** Asked for a code with `newAccount: false` for an email that has no account. */
function isNoAccount(error: AuthError): boolean {
  return error.code === "otp_disabled" || error.code === "signup_disabled" || error.code === "user_not_found";
}

export function authFailure(error: AuthError): Failure {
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
  if (error.hint === "invalid_last_period_start" || error.hint === "invalid_typical_cycle_length") return "invalid-period";
  if (error.message.includes("Failed to fetch") || error.code === "") return "offline";
  return "unknown";
}

/**
 * Emails her a one-time code. Only sign-up passes `newAccount: true`, and it
 * asks her age first, so an emailed code never creates an account for someone
 * the app has turned away as under 18. Signing in never creates one. (Google
 * does: see google.ts.)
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

/** Signs her in on this phone with the code from her email. */
export async function verifySignInCode(email: string, code: string): Promise<Outcome> {
  const { error } = await backend().auth.verifyOtp({ email, token: code, type: "email" });
  return error ? failed(authFailure(error)) : ok;
}

export interface Profile {
  displayName: string;
  /** What she told onboarding about her cycle (issue #5), nulls for "not sure". The cycle rules (src/cycle/rules.ts) start from this. */
  cycleInfo: CycleInfo;
  /** Whether the daily Period Prep job may push her (issue #16). Off unless she turns it on in Account Settings. */
  periodPrepOn: boolean;
}

/** Her Profile, or null if she hasn't finished signing up. Undefined if it couldn't be read. */
export async function loadProfile(): Promise<Profile | null | undefined> {
  const { data, error } = await backend()
    .from("profiles")
    .select("display_name, last_period_start, typical_cycle_length, period_prep_on")
    .maybeSingle<{
      display_name: string;
      last_period_start: string | null;
      typical_cycle_length: number | null;
      period_prep_on: boolean;
    }>();
  if (error) return undefined;
  if (!data) return null;
  return {
    displayName: data.display_name,
    cycleInfo: {
      lastPeriodStart: data.last_period_start,
      typicalCycleLength: data.typical_cycle_length,
    },
    periodPrepOn: data.period_prep_on,
  };
}

export type SignupOutcome = { ok: true; created: boolean } | { ok: false; failure: Failure };

/**
 * Creates her Profile. The server checks her age again from `dateOfBirth`
 * and keeps only the year (supabase/migrations, `complete_signup`), and
 * checks what she told us about her last period too (issue #5): her last
 * period start, and her typical cycle length, either null when she was not
 * sure. `created` is false when she already had a Profile, which is left
 * unchanged, cycle answers included.
 */
export async function completeSignup(details: {
  displayName: string;
  dateOfBirth: CalendarDate;
  cycleInfo?: CycleInfo;
}): Promise<SignupOutcome> {
  const result = await backend().rpc("complete_signup", {
    name: details.displayName,
    born_on: details.dateOfBirth,
    consent: CONSENT_VERSION,
    last_period_start: details.cycleInfo?.lastPeriodStart ?? null,
    typical_cycle_length: details.cycleInfo?.typicalCycleLength ?? null,
  });
  if (result.error) return failed(databaseFailure(result.error));
  const created: unknown = result.data;
  // Her preferences may sync now that she has a Profile.
  requestSync();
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
  // Her standing Quick Wipe token goes with this sign-in (issue #18), so it
  // cannot outlive the session that minted it. A pending deletion is kept.
  await forgetDeletionCredential(realQuickWipeDeps()).catch(() => undefined);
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

export async function signedInOnThisPhone(): Promise<boolean> {
  return (await currentSession()) !== null;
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

/**
 * Whether she is signed in but never finished signing up. False while
 * checking, and when it can't be checked.
 */
/**
 * Her Profile, for screens that need her cycle answers as well as her name
 * (Home's Period Window, issue #6). Undefined while signing-in state or the
 * Profile is still being read; null when signed out, when she has no Profile
 * yet, or when it couldn't be read — so local Logs can still drive the cycle
 * rules without her Profile.
 */
export function useProfile(signedIn: boolean | undefined): Profile | null | undefined {
  const [loaded, setLoaded] = useState<{ profile: Profile | null }>();
  useEffect(() => {
    if (signedIn !== true) return;
    let current = true;
    void loadProfile().then((profile) => {
      if (current) setLoaded({ profile: profile ?? null });
    });
    return () => {
      current = false;
    };
  }, [signedIn]);
  if (signedIn === undefined) return undefined;
  if (!signedIn || !backendConfigured) return null;
  return loaded?.profile;
}

export function useUnfinishedAccount(signedIn: boolean | undefined): boolean {
  const [unfinished, setUnfinished] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    void loadProfile().then((profile) => { setUnfinished(profile === null); });
  }, [signedIn]);
  return signedIn === true && unfinished;
}
