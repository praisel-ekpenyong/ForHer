import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.ts";
import { newClient, signedUp, type TestAccount } from "./support/accounts.ts";

// Row-level security on Circle Members (issue #10; spec, "Security checks"):
// each User reads and changes only her own Support Circle. These talk to local
// Supabase the way a modified app could, with only the public anon key.

test.describe.configure({ mode: "serial" });

interface CircleMemberRow {
  id: string;
  name: string | null;
  phone: string | null;
  channel: string | null;
  wording?: unknown;
  heads_up?: boolean;
  removed?: boolean;
  updated_at: string;
  user_id?: string;
}

const member = (overrides: Partial<CircleMemberRow> = {}): CircleMemberRow => ({
  id: randomUUID(),
  name: "Mum",
  phone: "+2348031234567",
  channel: "sms",
  updated_at: "2026-12-10T09:00:00Z",
  ...overrides,
});

function push(account: TestAccount, row: CircleMemberRow) {
  return account.client.from("circle_members").upsert(row, { onConflict: "user_id,id" }).select("id, name");
}

test("one User cannot read or change another User's Circle Members", async () => {
  const ada = await signedUp("circle-ada", "Ada");
  const bisi = await signedUp("circle-bisi", "Bisi");
  const adasMum = member();
  expect((await push(ada, adasMum)).error).toBeNull();

  const everything = await bisi.client.from("circle_members").select("user_id, name, phone");
  expect(everything.error).toBeNull();
  expect(everything.data).toEqual([]);

  const change = await bisi.client.from("circle_members").update({ phone: "+2349012345678" }).eq("user_id", ada.userId).select();
  expect(change.data).toEqual([]);

  // Grants refuse this one before row-level security is consulted: the
  // insert and update column grants (…_circle_members.sql) do not list
  // `user_id`, so naming Ada as the owner gets 42501 either way.
  const namingAda = await push(bisi, { ...adasMum, user_id: ada.userId, phone: "+2349012345678", updated_at: "2026-12-10T10:00:00Z" });
  expect(namingAda.error?.code).toBe("42501");

  // An overwrite by Circle Member id alone names only granted columns, so
  // row-level security is the only thing between Bisi and Ada's row: the
  // update policy sees no row of Ada's for her to change.
  const changeById = await bisi.client.from("circle_members").update({ phone: "+2349012345678" }).eq("id", adasMum.id).select();
  expect(changeById.error).toBeNull();
  expect(changeById.data).toEqual([]);

  // The upsert overwrite grants allow: no `user_id`, Ada's Circle Member
  // id, a new number and a later edit. `user_id` defaults to Bisi, so this
  // can land at most as her own row; Ada's row must be unchanged below.
  const overwrite = await push(bisi, { id: adasMum.id, name: adasMum.name, phone: "+2349012345678", channel: adasMum.channel, updated_at: "2026-12-10T10:00:00Z" });
  expect(overwrite.error).toBeNull();

  const remove = await bisi.client.from("circle_members").delete().eq("user_id", ada.userId).select();
  expect(remove.data ?? []).toEqual([]);

  const adas = await ada.client.from("circle_members").select("id, phone");
  expect(adas.data).toEqual([{ id: adasMum.id, phone: "+2348031234567" }]);

  // Bisi's grants-allowed overwrite landed as her own separate row with the
  // same Circle Member id, which is allowed; Ada's row above is untouched.
  const bisis = await bisi.client.from("circle_members").select("id, phone");
  expect(bisis.data).toEqual([{ id: adasMum.id, phone: "+2349012345678" }]);
});

test("the same Circle Member id in two accounts stays two separate rows", async () => {
  const chi = await signedUp("circle-chi", "Chi");
  const dayo = await signedUp("circle-dayo", "Dayo");
  const id = randomUUID();

  expect((await push(chi, member({ id, name: "Chi's sister" }))).error).toBeNull();
  expect((await push(dayo, member({ id, name: "Dayo's friend" }))).error).toBeNull();

  expect((await chi.client.from("circle_members").select("name")).data).toEqual([{ name: "Chi's sister" }]);
  expect((await dayo.client.from("circle_members").select("name")).data).toEqual([{ name: "Dayo's friend" }]);
});

test("signed-out visitors cannot read or write Circle Members", async () => {
  const anon = newClient();

  const read = await anon.from("circle_members").select("*");
  expect(read.data ?? []).toEqual([]);
  expect(read.error?.code).toBe("42501");

  const write = await anon.from("circle_members").insert(member());
  expect(write.error?.code).toBe("42501");
});

test("a removed Circle Member keeps no details on the server", async () => {
  const efe = await signedUp("circle-removed", "Efe");
  const sister = member({ name: "Sister", wording: { "call-me": "Call me o" }, heads_up: true });
  await push(efe, sister);

  const withDetails = await push(efe, { ...sister, removed: true, updated_at: "2026-12-10T10:00:00Z" });
  expect(withDetails.error?.code).toBe("23514");

  const removed = await push(efe, {
    id: sister.id, name: null, phone: null, channel: null, wording: {}, heads_up: false, removed: true, updated_at: "2026-12-10T10:00:00Z",
  });
  expect(removed.error).toBeNull();
  const stored = await efe.client.from("circle_members").select("name, phone, channel, wording, removed").single();
  expect(stored.data).toEqual({ name: null, phone: null, channel: null, wording: {}, removed: true });
});

test("only well-formed Circle Members can be stored", async () => {
  const funmi = await signedUp("circle-shape", "Funmi");

  for (const bad of [
    member({ phone: "08031234567" }),
    member({ phone: "+447700900123" }),
    member({ channel: "email" }),
    member({ name: "  Mum  " }),
    member({ name: "x".repeat(61) }),
    member({ wording: { "pregnancy-test": "x" } }),
    member({ wording: { "call-me": "x".repeat(501) } }),
    member({ wording: ["call me"] }),
    member({ name: null }),
  ]) {
    expect((await push(funmi, bad)).error?.code, JSON.stringify(bad)).toBe("23514");
  }
});

test("the server keeps the most recent edit of a Circle Member", async () => {
  const gbemi = await signedUp("circle-lww", "Gbemi");
  const friend = member({ name: "Friend" });

  await push(gbemi, { ...friend, channel: "whatsapp", updated_at: "2026-12-10T10:00:00Z" });
  await push(gbemi, { ...friend, channel: "sms", updated_at: "2026-12-10T09:30:00Z" });

  const kept = await gbemi.client.from("circle_members").select("channel").single<{ channel: string }>();
  expect(kept.data?.channel).toBe("whatsapp");
});
