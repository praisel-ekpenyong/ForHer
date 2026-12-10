import { expect, test } from "./fixtures.ts";
import { newClient, signedUp, type TestAccount } from "./support/accounts.ts";

// Row-level security on push subscriptions and the Period Prep setting
// (issue #16): each User stores and reads only her own subscriptions, and
// changes only her own Profile setting. These talk to local Supabase the
// way a modified app could, with only the public anon key.

test.describe.configure({ mode: "serial" });

interface SubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_id?: string;
}

const subscription = (overrides: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  endpoint: "https://push.example/ada-phone",
  p256dh: `B${"A".repeat(86)}`,
  auth: "A".repeat(22),
  ...overrides,
});

function store(account: TestAccount, row: SubscriptionRow) {
  return account.client
    .from("push_subscriptions")
    .upsert(row, { onConflict: "user_id,endpoint" })
    .select("endpoint, p256dh, auth");
}

test("one User cannot read, change or remove another User's subscriptions", async () => {
  const ada = await signedUp("push-ada", "Ada");
  const bisi = await signedUp("push-bisi", "Bisi");
  const hers = subscription();
  expect((await store(ada, hers)).error).toBeNull();

  const everything = await bisi.client.from("push_subscriptions").select("user_id, endpoint");
  expect(everything.error).toBeNull();
  expect(everything.data).toEqual([]);

  const change = await bisi.client
    .from("push_subscriptions")
    .update({ p256dh: `B${"B".repeat(86)}` })
    .eq("user_id", ada.userId)
    .select();
  expect(change.data).toEqual([]);

  const remove = await bisi.client.from("push_subscriptions").delete().eq("user_id", ada.userId).select();
  expect(remove.data ?? []).toEqual([]);

  const overwrite = await store(bisi, { ...hers, user_id: ada.userId });
  expect(overwrite.error?.code).toBe("42501");

  const adas = await ada.client.from("push_subscriptions").select("endpoint, p256dh, auth");
  expect(adas.data).toEqual([hers]);
});

test("signed-out visitors cannot read or write subscriptions", async () => {
  const anon = newClient();

  const read = await anon.from("push_subscriptions").select("*");
  expect(read.data ?? []).toEqual([]);
  expect(read.error?.code).toBe("42501");

  const write = await anon.from("push_subscriptions").insert(subscription());
  expect(write.error?.code).toBe("42501");
});

test("only well-formed subscriptions can be stored", async () => {
  const chi = await signedUp("push-shape", "Chi");

  for (const bad of [
    subscription({ endpoint: "http://push.example/phone" }),
    subscription({ endpoint: "not a url at all, but long enough here" }),
    subscription({ p256dh: "short" }),
    subscription({ auth: "tiny" }),
  ]) {
    expect((await store(chi, bad)).error?.code, JSON.stringify(bad)).toBe("23514");
  }
});

test("she turns Period Prep on only for herself", async () => {
  const dayo = await signedUp("push-setting-dayo", "Dayo");
  const efe = await signedUp("push-setting-efe", "Efe");

  const own = await dayo.client
    .from("profiles")
    .update({ period_prep_on: true })
    .eq("user_id", dayo.userId)
    .select("period_prep_on");
  expect(own.error).toBeNull();
  expect(own.data).toEqual([{ period_prep_on: true }]);

  const hers = await efe.client
    .from("profiles")
    .update({ period_prep_on: false })
    .eq("user_id", dayo.userId)
    .select("period_prep_on");
  expect(hers.data).toEqual([]);

  const still = await dayo.client.from("profiles").select("period_prep_on").single<{ period_prep_on: boolean }>();
  expect(still.data).toEqual({ period_prep_on: true });
});
