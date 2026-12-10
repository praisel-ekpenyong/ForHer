import { expect, test } from "./fixtures.ts";
import { newClient, signedInWithoutProfile as signedIn, signedUp } from "./support/accounts.ts";

// Row-level security on Profiles (issue #3; spec, "Security checks"): each
// User reads and changes only her own Profile, and nobody can skip the age
// check by writing a Profile directly. These talk to local Supabase the way
// a modified app could, with only the public anon key.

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
  // Exact column set, as in app-lock-security.spec.ts: the cycle columns
  // are issue #5's and period_prep_on is issue #16's, not stored secrets.
  expect(Object.keys(data ?? {}).sort()).toEqual(
    [
      "adult_confirmed", "consent_given_at", "consent_version", "created_at", "display_name",
      "last_period_start", "period_prep_on", "typical_cycle_length", "updated_at", "user_id",
      "year_of_birth",
    ],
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

test("signing up again with an account that has a Profile changes nothing, and says so", async () => {
  const fola = await signedIn("rls-again");

  const first = await fola.client.rpc("complete_signup", { name: "Fola", born_on: "1990-01-01", consent: "2026-12-10" });
  const again = await fola.client.rpc("complete_signup", { name: "Someone else", born_on: "1980-01-01", consent: "2026-12-10" });

  expect(first.data).toBe(true);
  expect(again.data).toBe(false);
  const { data } = await fola.client.from("profiles").select("display_name, year_of_birth").single();
  expect(data).toEqual({ display_name: "Fola", year_of_birth: 1990 });
});

test("only an account without a Profile can be deleted this way, and only by its owner", async () => {
  const gozie = await signedUp("rls-delete", "Gozie");

  const mine = await gozie.client.rpc("delete_unfinished_account");
  expect(mine.data).toBe(false);
  expect((await gozie.client.from("profiles").select("display_name")).data).toEqual([{ display_name: "Gozie" }]);

  const signedOut = await newClient().rpc("delete_unfinished_account");
  expect(signedOut.error?.code).toBe("42501");
});

test("an account without a Profile cannot store preferences or Circle Members", async () => {
  const halima = await signedIn("rls-noprofile");

  const preference = await halima.client.from("preferences").insert({ key: "essentials", ids: ["pads"], updated_at: "2026-12-10T09:00:00Z" });
  expect(preference.error?.code).toBe("42501");

  const circleMember = await halima.client.from("circle_members").insert({
    id: "6f1c2a9e-3b7d-4c1e-9a52-0d8e4f6b1c23", name: "Mum", phone: "+2348031234567", channel: "sms", updated_at: "2026-12-10T09:00:00Z",
  });
  expect(circleMember.error?.code).toBe("42501");
});
