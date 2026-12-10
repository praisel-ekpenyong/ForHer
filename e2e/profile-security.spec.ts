import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";
import { expect, test } from "./fixtures.ts";
import { newEmail, signInEmailTo } from "./support/mail.ts";

// Row-level security on Profiles (issue #3; spec, "Security checks"): each
// User reads and changes only her own Profile, and nobody can skip the age
// check by writing a Profile directly. These talk to local Supabase the way
// a modified app could, with only the public anon key.

const env = loadEnv("e2e", process.cwd(), "VITE_");
const url = env["VITE_SUPABASE_URL"] ?? "";
const anonKey = env["VITE_SUPABASE_ANON_KEY"] ?? "";

function newClient() {
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function signedIn(label: string): Promise<{ client: ReturnType<typeof newClient>; userId: string }> {
  const client = newClient();
  const email = newEmail(label);
  const { error } = await client.auth.signInWithOtp({ email });
  if (error) throw error;
  const { code } = await signInEmailTo(email);
  const { data, error: verifyError } = await client.auth.verifyOtp({ email, token: code, type: "email" });
  if (verifyError || !data.user) throw verifyError ?? new Error("no user");
  return { client, userId: data.user.id };
}

async function signedUp(label: string, name: string) {
  const user = await signedIn(label);
  const { error } = await user.client.rpc("complete_signup", { name, born_on: "1996-03-14", consent: "2026-12-10" });
  if (error) throw error;
  return user;
}

test.describe.configure({ mode: "serial" });

test("one User cannot read or change another User's Profile", async () => {
  const ada = await signedUp("rls-ada", "Ada");
  const bisi = await signedUp("rls-bisi", "Bisi");

  const everything = await bisi.client.from("profiles").select("user_id");
  expect(everything.error).toBeNull();
  expect(everything.data).toEqual([{ user_id: bisi.userId }]);

  const adas = await bisi.client.from("profiles").select("*").eq("user_id", ada.userId);
  expect(adas.data).toEqual([]);

  const rename = await bisi.client.from("profiles").update({ display_name: "Hacked" }).eq("user_id", ada.userId).select();
  expect(rename.data).toEqual([]);
  const adaNow = await ada.client.from("profiles").select("display_name").single<{ display_name: string }>();
  expect(adaNow.data?.display_name).toBe("Ada");
});

test("signed-out visitors cannot read Profiles", async () => {
  await signedUp("rls-visible", "Chi");

  const { data, error } = await newClient().from("profiles").select("*");

  expect(data ?? []).toEqual([]);
  expect(error?.code).toBe("42501");
});

test("only year of birth, the adult flag and consent are stored", async () => {
  const dayo = await signedUp("rls-stored", "Dayo");

  const { data } = await dayo.client.from("profiles").select("*").single<Record<string, unknown>>();

  expect(data).toMatchObject({ display_name: "Dayo", year_of_birth: 1996, adult_confirmed: true, consent_version: "2026-12-10" });
  expect(typeof data?.["consent_given_at"]).toBe("string");
  expect(Object.keys(data ?? {}).sort()).toEqual(
    ["adult_confirmed", "consent_given_at", "consent_version", "created_at", "display_name", "updated_at", "user_id", "year_of_birth"],
  );
});

test("no one can skip the age check by writing a Profile or its age fields directly", async () => {
  const eve = await signedIn("rls-direct");

  const insert = await eve.client
    .from("profiles")
    .insert({ user_id: eve.userId, display_name: "Eve", year_of_birth: 1990, adult_confirmed: true, consent_version: "x" });
  expect(insert.error?.code).toBe("42501");

  await eve.client.rpc("complete_signup", { name: "Eve", born_on: "1990-01-01", consent: "2026-12-10" });
  const changeAge = await eve.client.from("profiles").update({ year_of_birth: 2012 }).eq("user_id", eve.userId);
  expect(changeAge.error?.code).toBe("42501");
});

test("the server refuses someone under 18 and stores nothing about them", async () => {
  const young = await signedIn("rls-young");

  const { error } = await young.client.rpc("complete_signup", { name: "Teen", born_on: "2012-05-05", consent: "2026-12-10" });

  expect(error?.hint).toBe("under_18");
  const profile = await young.client.from("profiles").select("*").maybeSingle();
  expect(profile.data).toBeNull();
});
