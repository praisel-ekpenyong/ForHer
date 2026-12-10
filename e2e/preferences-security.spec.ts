import { expect, test } from "./fixtures.ts";
import { newClient, signedUp, type TestAccount } from "./support/accounts.ts";

// Row-level security on synced preferences (issue #15; spec, "Security
// checks"): each User reads and changes only her own liked meals and
// essentials. These talk to local Supabase the way a modified app could, with
// only the public anon key.

test.describe.configure({ mode: "serial" });

function push(account: TestAccount, list: { key: string; ids: string[]; updated_at: string; user_id?: string }) {
  return account.client.from("preferences").upsert(list, { onConflict: "user_id,key" }).select("key, ids");
}

test("one User cannot read or change another User's preferences", async () => {
  const ada = await signedUp("prefs-ada", "Ada");
  const bisi = await signedUp("prefs-bisi", "Bisi");
  expect((await push(ada, { key: "liked-meals", ids: ["moi-moi"], updated_at: "2026-12-10T09:00:00Z" })).error).toBeNull();

  const everything = await bisi.client.from("preferences").select("user_id");
  expect(everything.error).toBeNull();
  expect(everything.data).toEqual([]);

  const change = await bisi.client.from("preferences").update({ ids: [] }).eq("user_id", ada.userId).select();
  expect(change.data).toEqual([]);

  const overwrite = await push(bisi, { user_id: ada.userId, key: "liked-meals", ids: [], updated_at: "2026-12-10T10:00:00Z" });
  expect(overwrite.error?.code).toBe("42501");

  const remove = await bisi.client.from("preferences").delete().eq("user_id", ada.userId).select();
  expect(remove.data ?? []).toEqual([]);

  const adas = await ada.client.from("preferences").select("key, ids");
  expect(adas.data).toEqual([{ key: "liked-meals", ids: ["moi-moi"] }]);
});

test("signed-out visitors cannot read or write preferences", async () => {
  const anon = newClient();

  const read = await anon.from("preferences").select("*");
  expect(read.data ?? []).toEqual([]);
  expect(read.error?.code).toBe("42501");

  const write = await anon.from("preferences").insert({ key: "essentials", ids: ["pads"], updated_at: "2026-12-10T09:00:00Z" });
  expect(write.error?.code).toBe("42501");
});

test("the server keeps the most recent edit, and a phone's clock can't claim the future", async () => {
  const chi = await signedUp("prefs-lww", "Chi");

  await push(chi, { key: "essentials", ids: ["cup"], updated_at: "2026-12-10T10:00:00Z" });
  await push(chi, { key: "essentials", ids: ["pads"], updated_at: "2026-12-10T09:00:00Z" });
  const kept = await chi.client.from("preferences").select("ids").single<{ ids: string[] }>();
  expect(kept.data?.ids).toEqual(["cup"]);

  await push(chi, { key: "essentials", ids: ["tampons"], updated_at: "2999-01-01T00:00:00Z" });
  const future = await chi.client.from("preferences").select("ids, updated_at, synced_at").single<{ ids: string[]; updated_at: string; synced_at: string }>();
  expect(future.data?.ids).toEqual(["tampons"]);
  expect(Date.parse(future.data?.updated_at ?? "")).toBeLessThanOrEqual(Date.now() + 60_000);
  expect(Date.parse(future.data?.synced_at ?? "")).toBeGreaterThan(Date.parse("2026-12-10T10:00:00Z"));
});

test("only her known lists, holding ids, can be stored", async () => {
  const dayo = await signedUp("prefs-shape", "Dayo");

  const unknownList = await push(dayo, { key: "pregnancy-tests", ids: ["x"], updated_at: "2026-12-10T09:00:00Z" });
  expect(unknownList.error?.code).toBe("23514");

  const notAnId = await push(dayo, { key: "liked-meals", ids: ["<script>alert(1)</script>"], updated_at: "2026-12-10T09:00:00Z" });
  expect(notAnId.error?.code).toBe("23514");

  const tooMany = await push(dayo, {
    key: "liked-meals",
    ids: Array.from({ length: 101 }, (_, i) => `meal-${String(i)}`),
    updated_at: "2026-12-10T09:00:00Z",
  });
  expect(tooMany.error?.code).toBe("23514");
});
