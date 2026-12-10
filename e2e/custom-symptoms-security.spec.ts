import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.ts";
import { newClient, signedUp, type TestAccount } from "./support/accounts.ts";
import { signInEmailTo, untilAnotherCodeCanBeSent } from "./support/mail.ts";

// Row-level security on custom symptoms (issue #7; spec, "Security checks"):
// each User reads and changes only her own custom symptoms, behind the same
// Profile and App Lock gate as Logs. These talk to local Supabase the way a
// modified app could, with only the public anon key.

test.describe.configure({ mode: "serial" });

interface SymptomRow {
  id: string;
  name: string | null;
  removed?: boolean;
  updated_at: string;
  user_id?: string;
}

const symptom = (overrides: Partial<SymptomRow> = {}): SymptomRow => ({
  id: randomUUID(),
  name: "Zobo cravings",
  updated_at: "2026-12-10T09:00:00Z",
  ...overrides,
});

function push(account: TestAccount, row: SymptomRow) {
  return account.client.from("custom_symptoms").upsert(row, { onConflict: "user_id,id" }).select("id, name");
}

test("one User cannot read or change another User's custom symptoms", async () => {
  const ada = await signedUp("symptoms-ada", "Ada");
  const bisi = await signedUp("symptoms-bisi", "Bisi");
  const adas = symptom();
  expect((await push(ada, adas)).error).toBeNull();

  const everything = await bisi.client.from("custom_symptoms").select("user_id, name");
  expect(everything.error).toBeNull();
  expect(everything.data).toEqual([]);

  const change = await bisi.client.from("custom_symptoms").update({ name: "Stolen" }).eq("user_id", ada.userId).select();
  expect(change.data).toEqual([]);

  const overwrite = await push(bisi, { ...adas, user_id: ada.userId, name: "Stolen", updated_at: "2026-12-10T10:00:00Z" });
  expect(overwrite.error?.code).toBe("42501");

  const remove = await bisi.client.from("custom_symptoms").delete().eq("user_id", ada.userId).select();
  expect(remove.data ?? []).toEqual([]);

  const mine = await ada.client.from("custom_symptoms").select("id, name");
  expect(mine.data).toEqual([{ id: adas.id, name: "Zobo cravings" }]);
});

test("the same custom symptom id in two accounts stays two separate symptoms", async () => {
  const chi = await signedUp("symptoms-chi", "Chi");
  const dayo = await signedUp("symptoms-dayo", "Dayo");
  const shared = symptom();

  expect((await push(chi, { ...shared, name: "Heat" })).error).toBeNull();
  expect((await push(dayo, { ...shared, name: "Cold" })).error).toBeNull();

  expect((await chi.client.from("custom_symptoms").select("name")).data).toEqual([{ name: "Heat" }]);
  expect((await dayo.client.from("custom_symptoms").select("name")).data).toEqual([{ name: "Cold" }]);
});

test("signed-out visitors cannot read or write custom symptoms", async () => {
  const anon = newClient();

  const read = await anon.from("custom_symptoms").select("*");
  expect(read.data ?? []).toEqual([]);
  expect(read.error?.code).toBe("42501");

  const write = await anon.from("custom_symptoms").insert(symptom());
  expect(write.error?.code).toBe("42501");
});

test("a removed custom symptom keeps no name, and a present one keeps its name", async () => {
  const efe = await signedUp("symptoms-removed", "Efe");
  const mine = symptom();
  await push(efe, mine);

  const withName = await push(efe, { ...mine, removed: true, updated_at: "2026-12-10T10:00:00Z" });
  expect(withName.error?.code).toBe("23514");

  const removed = await push(efe, { ...mine, name: null, removed: true, updated_at: "2026-12-10T10:00:00Z" });
  expect(removed.error).toBeNull();
  const stored = await efe.client.from("custom_symptoms").select("name, removed").single();
  expect(stored.data).toEqual({ name: null, removed: true });
});

test("only well-formed custom symptom names can be stored", async () => {
  const funmi = await signedUp("symptoms-shape", "Funmi");

  for (const bad of [
    symptom({ name: "" }),
    symptom({ name: "   " }),
    symptom({ name: "  untrimmed  " }),
    symptom({ name: "x".repeat(61) }),
    symptom({ name: "two\nlines" }),
  ]) {
    expect((await push(funmi, bad)).error?.code, JSON.stringify(bad)).toBe("23514");
  }
});

test("the server keeps the most recent rename of a custom symptom", async () => {
  const gbemi = await signedUp("symptoms-lww", "Gbemi");
  const mine = symptom();

  await push(gbemi, { ...mine, name: "Zobo time", updated_at: "2026-12-10T10:00:00Z" });
  await push(gbemi, { ...mine, name: "Zobo cravings", updated_at: "2026-12-10T09:30:00Z" });

  const kept = await gbemi.client.from("custom_symptoms").select("name").single<{ name: string }>();
  expect(kept.data?.name).toBe("Zobo time");
});

test("a new-device session cannot read custom symptoms until the PIN is entered", async () => {
  const halima = await signedUp("symptoms-applock", "Halima");
  expect((await push(halima, symptom())).error).toBeNull();
  expect((await halima.client.rpc("set_app_lock_pin", { p_pin: "1234", p_device_id: "test-device-a" })).error).toBeNull();

  const fresh = newClient();
  await untilAnotherCodeCanBeSent(halima.email);
  const { error } = await fresh.auth.signInWithOtp({ email: halima.email, options: { shouldCreateUser: false } });
  expect(error).toBeNull();
  const { data, error: verifyError } = await fresh.auth.verifyOtp({
    email: halima.email,
    token: (await signInEmailTo(halima.email, 1)).code,
    type: "email",
  });
  if (verifyError || !data.user) throw verifyError ?? new Error("no user");
  const newPhone: TestAccount = { client: fresh, userId: data.user.id, email: halima.email };

  expect((await newPhone.client.from("custom_symptoms").select("name")).data).toEqual([]);
  expect((await push(newPhone, symptom())).error?.code).toBe("42501");

  const right = await newPhone.client.rpc("verify_app_lock_pin", { p_pin: "1234", p_device_id: "test-device-b" });
  expect(right.error).toBeNull();
  expect((await newPhone.client.from("custom_symptoms").select("name")).data).toEqual([{ name: "Zobo cravings" }]);
});
