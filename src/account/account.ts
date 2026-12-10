import type { AuthError, PostgrestError, Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { backend, backendConfigured } from "../backend/backend.ts";
import type { CalendarDate } from "./age.ts";
import { CONSENT_VERSION } from "./consent.ts";

/**
 * Her account on the server: signing in with a one-time email code (issue #3),
 * and her Profile. Every screen goes through here, never to Supabase directly.
 */

export type Failure = "offline" | "wrong-code" | "too-many-tries" | "under-18" | "invalid-date" | "unknown";
export type Outcome = { ok: true } | { ok: false; failure: Failure };

const ok: Outcome = { ok: true };
const failed = (failure: Failure): Outcome => ({ ok: false, failure });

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

/** Emails her a one-time code. New and returning Users are signed in the same way. */
export async function sendSignInCode(email: string): Promise<Outcome> {
  const { error } = await backend().auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  return error ? failed(authFailure(error)) : ok;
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

/**
 * Creates her Profile. The server checks her age again from `dateOfBirth`
 * and keeps only the year (supabase/migrations, `complete_signup`).
 */
export async function completeSignup(details: { displayName: string; dateOfBirth: CalendarDate }): Promise<Outcome> {
  const { error } = await backend().rpc("complete_signup", {
    name: details.displayName,
    born_on: details.dateOfBirth,
    consent: CONSENT_VERSION,
  });
  return error ? failed(databaseFailure(error)) : ok;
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
