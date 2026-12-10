import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";
import { newEmail, signInEmailTo, untilAnotherCodeCanBeSent } from "./mail.ts";

// Talks to local Supabase the way any app could, with only the public anon key.

const env = loadEnv("e2e", process.cwd(), "VITE_");
const url = env["VITE_SUPABASE_URL"] ?? "";
const anonKey = env["VITE_SUPABASE_ANON_KEY"] ?? "";

export function newClient() {
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

// The well-known service-role key of a *local* Supabase stack (the same demo
// secret every local stack uses; `supabase status` prints it). Test-only:
// this support code runs in Playwright's Node process, never in the app or
// its bundle, and the key is used only against a loopback stack. Override
// with SUPABASE_SERVICE_ROLE_KEY for a non-default local stack. Granting
// support staff (issue #19) needs this key: the staff table is sealed to
// every API role, and only the service role (or the dashboard SQL editor)
// can write it.
const LOCAL_DEMO_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

function isLoopbackStack(): boolean {
  try {
    return ["127.0.0.1", "localhost", "::1"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** A service-role client for seeding what no signed-in account may write (tests only). */
export function serviceClient() {
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? (isLoopbackStack() ? LOCAL_DEMO_SERVICE_ROLE_KEY : "");
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is needed to seed support staff in e2e tests");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface TestAccount {
  client: ReturnType<typeof newClient>;
  userId: string;
  email: string;
}

/** A new account, signed in with an email code, with no Profile yet. */
export async function signedInWithoutProfile(label: string): Promise<TestAccount> {
  const client = newClient();
  const email = newEmail(label);
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw error;
  const { code } = await signInEmailTo(email);
  const { data, error: verifyError } = await client.auth.verifyOtp({ email, token: code, type: "email" });
  if (verifyError || !data.user) throw verifyError ?? new Error("no user");
  return { client, userId: data.user.id, email };
}

/**
 * Her account signed in again with a new code, as on another phone: a new
 * auth session. `emailsSoFar` is how many sign-in emails it was sent before.
 */
export async function anotherSession(account: TestAccount, emailsSoFar: number): Promise<TestAccount> {
  const client = newClient();
  await untilAnotherCodeCanBeSent(account.email);
  const { error } = await client.auth.signInWithOtp({ email: account.email, options: { shouldCreateUser: false } });
  if (error) throw error;
  const { code } = await signInEmailTo(account.email, emailsSoFar);
  const { error: verifyError } = await client.auth.verifyOtp({ email: account.email, token: code, type: "email" });
  if (verifyError) throw verifyError;
  return { ...account, client };
}

/** Gives an account the support staff role (issue #19), as the dashboard SQL would. */
export async function makeStaff(account: TestAccount): Promise<void> {
  const { error } = await serviceClient().from("support_staff").insert({ user_id: account.userId });
  if (error) throw error;
}

/** A new account that finished sign-up: an adult born in 1996. */
export async function signedUp(label: string, name: string): Promise<TestAccount> {
  const account = await signedInWithoutProfile(label);
  const { error } = await account.client.rpc("complete_signup", { name, born_on: "1996-03-14", consent: "2026-12-10" });
  if (error) throw error;
  return account;
}
