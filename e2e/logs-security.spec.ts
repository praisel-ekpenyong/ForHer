import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.ts";
import { newClient, signedInWithoutProfile, signedUp, type TestAccount } from "./support/accounts.ts";

// Row-level security on Logs (issue #5; spec, "Security checks"): each User
// reads and changes only her own period days. These talk to local Supabase
// the way a modified app could, with only the public anon key.

test.describe.configure({ mode: "serial" });

interface LogRow {
  id: string;
  date: string;
  flow: string | null;
  pain_score?: number | null;
  pain_locations?: string[];
  symptom_ids?: string[];
  mood?: string | null;
  pain_relief_taken?: boolean | null;
  notes?: string | null;
  removed?: boolean;
  updated_at: string;
  user_id?: string;
}

const logDay = (overrides: Partial<LogRow> = {}): LogRow => ({
  id: randomUUID(),
  date: "2020-01-06",
  flow: "heavy",
  updated_at: "2026-12-10T09:00:00Z",
  ...overrides,
});

function push(account: TestAccount, row: LogRow) {
  return account.client.from("logs").upsert(row, { onConflict: "user_id,date" }).select("id, flow");
}

test("one User cannot read or change another User's Logs", async () => {
  const ada = await signedUp("logs-ada", "Ada");
  const bisi = await signedUp("logs-bisi", "Bisi");
  const adasDay = logDay();
  expect((await push(ada, adasDay)).error).toBeNull();

  const everything = await bisi.client.from("logs").select("user_id, date, flow");
  expect(everything.error).toBeNull();
  expect(everything.data).toEqual([]);

  const change = await bisi.client.from("logs").update({ flow: "light" }).eq("user_id", ada.userId).select();
  expect(change.data).toEqual([]);

  const overwrite = await push(bisi, { ...adasDay, user_id: ada.userId, flow: "light", updated_at: "2026-12-10T10:00:00Z" });
  expect(overwrite.error?.code).toBe("42501");

  const remove = await bisi.client.from("logs").delete().eq("user_id", ada.userId).select();
  expect(remove.data ?? []).toEqual([]);

  const adas = await ada.client.from("logs").select("id, flow");
  expect(adas.data).toEqual([{ id: adasDay.id, flow: "heavy" }]);
});

test("the same day in two accounts stays two separate Logs", async () => {
  const chi = await signedUp("logs-chi", "Chi");
  const dayo = await signedUp("logs-dayo", "Dayo");
  const shared = logDay();

  expect((await push(chi, { ...shared, flow: "light" })).error).toBeNull();
  expect((await push(dayo, { ...shared, flow: "heavy" })).error).toBeNull();

  expect((await chi.client.from("logs").select("flow")).data).toEqual([{ flow: "light" }]);
  expect((await dayo.client.from("logs").select("flow")).data).toEqual([{ flow: "heavy" }]);
});

test("signed-out visitors cannot read or write Logs", async () => {
  const anon = newClient();

  const read = await anon.from("logs").select("*");
  expect(read.data ?? []).toEqual([]);
  expect(read.error?.code).toBe("42501");

  const write = await anon.from("logs").insert(logDay());
  expect(write.error?.code).toBe("42501");
});

test("a removed day keeps no flow on the server", async () => {
  const efe = await signedUp("logs-removed", "Efe");
  const day = logDay();
  await push(efe, day);

  const withFlow = await push(efe, { ...day, removed: true, updated_at: "2026-12-10T10:00:00Z" });
  expect(withFlow.error?.code).toBe("23514");

  const removed = await push(efe, { ...day, flow: null, removed: true, updated_at: "2026-12-10T10:00:00Z" });
  expect(removed.error).toBeNull();
  const stored = await efe.client.from("logs").select("flow, removed").single();
  expect(stored.data).toEqual({ flow: null, removed: true });
});

test("only well-formed period day Logs can be stored", async () => {
  const funmi = await signedUp("logs-shape", "Funmi");

  for (const bad of [
    logDay({ flow: "spotting" }),
    logDay({ flow: null }),
    logDay({ date: "2999-01-01" }),
    logDay({ date: "1899-12-31" }),
  ]) {
    expect((await push(funmi, bad)).error?.code, JSON.stringify(bad)).not.toBeNull();
  }

  // ADR-0007: there is nowhere to put sexual-health data.
  const withForbiddenField = await funmi.client
    .from("logs")
    .insert({ ...logDay(), sexual_activity: "yes" } as LogRow);
  expect(withForbiddenField.error).not.toBeNull();
});

test("the server keeps the most recent edit of a day's flow", async () => {
  const gbemi = await signedUp("logs-lww", "Gbemi");
  const day = logDay();

  await push(gbemi, { ...day, flow: "heavy", updated_at: "2026-12-10T10:00:00Z" });
  await push(gbemi, { ...day, flow: "light", updated_at: "2026-12-10T09:30:00Z" });

  const kept = await gbemi.client.from("logs").select("flow").single<{ flow: string }>();
  expect(kept.data?.flow).toBe("heavy");
});

test("a full day's Log stores pain, where it hurts, symptoms, mood, pain relief and notes", async () => {
  const heddy = await signedUp("logs-full", "Heddy");
  const day = logDay({
    flow: "medium",
    pain_score: 8,
    pain_locations: ["lower-abdomen", "lower-back"],
    symptom_ids: ["headache", "019b8f00-0000-7000-8000-000000000001"],
    mood: "low",
    pain_relief_taken: true,
    notes: "Rested all afternoon.",
  });
  expect((await push(heddy, day)).error).toBeNull();

  const stored = await heddy.client
    .from("logs")
    .select("flow, pain_score, pain_locations, symptom_ids, mood, pain_relief_taken, notes, removed")
    .single();
  expect(stored.data).toEqual({
    flow: "medium",
    pain_score: 8,
    pain_locations: ["lower-abdomen", "lower-back"],
    symptom_ids: ["headache", "019b8f00-0000-7000-8000-000000000001"],
    mood: "low",
    pain_relief_taken: true,
    notes: "Rested all afternoon.",
    removed: false,
  });
});

test("a day with pain and no flow stores, and a day holding nothing is refused", async () => {
  const ife = await signedUp("logs-painonly", "Ife");

  const painOnly = await push(ife, logDay({ flow: null, pain_score: 5 }));
  expect(painOnly.error).toBeNull();

  const empty = await push(ife, logDay({ date: "2020-01-07", flow: null }));
  expect(empty.error?.code).toBe("23514");

  const removedWithPain = await push(ife, logDay({ date: "2020-01-08", flow: null, removed: true, pain_score: 5 }));
  expect(removedWithPain.error?.code).toBe("23514");
});

test("only well-formed full Logs can be stored", async () => {
  const joke = await signedUp("logs-fullshape", "Joke");

  for (const bad of [
    logDay({ pain_score: 11 }),
    logDay({ pain_score: -1 }),
    logDay({ mood: "ecstatic" }),
    logDay({ pain_locations: ["elbow"] }),
    logDay({ symptom_ids: ["Not A Symptom!"] }),
    logDay({ notes: "x".repeat(1001) }),
    logDay({ notes: "  untrimmed  " }),
  ]) {
    expect((await push(joke, bad)).error?.code, JSON.stringify(bad)).toBe("23514");
  }
});

test("there is nowhere to put a medication name, a dose, or sexual-health data", async () => {
  const kemi = await signedUp("logs-forbidden", "Kemi");

  // ADR-0002: pain relief is yes/no only. ADR-0007: no sexual-health fields.
  for (const field of ["medication_name", "dose", "sexual_activity", "pregnancy_test", "contraception"]) {
    const write = await kemi.client.from("logs").insert({ ...logDay(), [field]: "yes" });
    expect(write.error, field).not.toBeNull();
  }
});

test("sign-up keeps her last period start and typical cycle length, and checks them", async () => {
  const funke = await signedInWithoutProfile("logs-cycleinfo");
  const created = await funke.client.rpc("complete_signup", {
    name: "Funke",
    born_on: "1996-03-14",
    consent: "2026-12-10",
    last_period_start: "2020-01-06",
    typical_cycle_length: 28,
  });
  expect(created.error).toBeNull();
  expect(created.data).toBe(true);

  const profile = await funke.client
    .from("profiles")
    .select("last_period_start, typical_cycle_length")
    .single<{ last_period_start: string; typical_cycle_length: number }>();
  expect(profile.data).toEqual({ last_period_start: "2020-01-06", typical_cycle_length: 28 });

  const future = await signedInWithoutProfile("logs-cyclefuture");
  const badStart = await future.client.rpc("complete_signup", {
    name: "Future",
    born_on: "1996-03-14",
    consent: "2026-12-10",
    last_period_start: "2999-01-01",
    typical_cycle_length: 28,
  });
  expect(badStart.error?.hint).toBe("invalid_last_period_start");

  const badLength = await future.client.rpc("complete_signup", {
    name: "Future",
    born_on: "1996-03-14",
    consent: "2026-12-10",
    last_period_start: "2020-01-06",
    typical_cycle_length: 91,
  });
  expect(badLength.error?.hint).toBe("invalid_typical_cycle_length");
});
