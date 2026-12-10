import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";
import { newEmail, signInEmailTo } from "./mail.ts";

// Talks to local Supabase the way any app could, with only the public anon key.

const env = loadEnv("e2e", process.cwd(), "VITE_");
const url = env["VITE_SUPABASE_URL"] ?? "";
const anonKey = env["VITE_SUPABASE_ANON_KEY"] ?? "";

export function newClient() {
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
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

/** A new account that finished sign-up: an adult born in 1996. */
export async function signedUp(label: string, name: string): Promise<TestAccount> {
  const account = await signedInWithoutProfile(label);
  const { error } = await account.client.rpc("complete_signup", { name, born_on: "1996-03-14", consent: "2026-12-10" });
  if (error) throw error;
  return account;
}
