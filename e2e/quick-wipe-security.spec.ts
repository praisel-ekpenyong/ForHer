import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.ts";
import { adminClient, authUserGone, rowsReferencing } from "./support/admin.ts";
import { newClient, signedUp, type TestAccount } from "./support/accounts.ts";

// The Quick Wipe server functions (issue #18): `delete_my_account` for the
// signed-in path, and the token pair for the offline path —
// `register_account_deletion_token` at sign-in, `redeem_account_deletion`
// signed out on reconnect. A token deletes exactly the account it was
// minted for, whoever presents it; nothing else can be deleted this way.
// These talk to local Supabase the way a modified app could, with only the
// public anon key (plus the local admin client to prove no rows remain).

test.describe.configure({ mode: "serial" });

const TOKEN = "quick-wipe-token-for-e2e-0123456789abcdef";

async function seedHerData(account: TestAccount): Promise<void> {
  const now = new Date().toISOString();
  const checks: PromiseLike<{ error: { message: string } | null }>[] = [
    account.client
      .from("preferences")
      .upsert({ key: "liked-meals", ids: ["moi-moi"], updated_at: now }, { onConflict: "user_id,key" }),
    account.client.from("circle_members").upsert(
      {
        id: randomUUID(),
        name: "Ada",
        phone: "+2347037654321",
        channel: "whatsapp",
        wording: {},
        heads_up: false,
        removed: false,
        updated_at: now,
      },
      { onConflict: "user_id,id" },
    ),
    account.client
      .from("logs")
      .upsert({ id: randomUUID(), date: "2026-12-10", flow: "heavy", updated_at: now }, { onConflict: "user_id,date" }),
    account.client
      .from("custom_symptoms")
      .upsert({ id: randomUUID(), name: "Zobo cravings", updated_at: now }, { onConflict: "user_id,id" }),
    account.client
      .from("push_subscriptions")
      .upsert(
        { endpoint: "https://push.example/her-phone", p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) },
        { onConflict: "user_id,endpoint" },
      ),
  ];
  for (const check of checks) {
    const { error } = await check;
    // A stack built before Period Prep (issue #16) has no push table yet.
    if (error && !error.message.includes("push_subscriptions")) throw new Error(error.message);
  }
  const member = await account.client.from("circle_members").select("id").limit(1);
  const memberId = member.data?.[0]?.id as string;
  const registered = await account.client.rpc("create_support_request", {
    request_id: randomUUID(),
    kind: "bring-food",
    recipients: [memberId],
    location_attached: false,
    sent_at: now,
    message_text: "I'm not feeling well. Could you bring me something to eat?",
  });
  expect(registered.error).toBeNull();
  const token = (registered.data as { token: string }[])[0]?.token ?? "";
  const acked = await newClient().rpc("record_acknowledgement", { token });
  expect(acked.error).toBeNull();
  // Her App Lock credential (private table) is deleted with the rest.
  const pin = await account.client.rpc("set_app_lock_pin", { p_pin: "1234", p_device_id: "qw-device" });
  expect(pin.error).toBeNull();
}

async function expectNothingLeft(userId: string): Promise<void> {
  expect(await authUserGone(userId)).toBe(true);
  const remaining = await rowsReferencing(userId);
  for (const [table, count] of Object.entries(remaining)) {
    expect(count, `rows left in ${table}`).toBe(0);
  }
}

test("redeeming her token signed in as someone else deletes her account and every row in it, and leaves the other account alone", async () => {
  const ada = await signedUp("qw-sec-ada", "Adaeze");
  const bola = await signedUp("qw-sec-bola", "Bisi");
  await seedHerData(ada);

  // Staff audit rows referencing her, both ways: Bola acted on Ada, and
  // Ada (as staff) acted on Bola. Quick Wipe must delete both (#61).
  const auditSeed = await adminClient().from("staff_audit").insert([
    { staff_user_id: bola.userId, action: "pin_reset", target_user_id: ada.userId },
    { staff_user_id: ada.userId, action: "lookup", target_user_id: bola.userId },
  ]);
  expect(auditSeed.error).toBeNull();
  expect((await rowsReferencing(ada.userId))["staff_audit"]).toBe(2);

  const minted = await ada.client.rpc("register_account_deletion_token", { p_token: TOKEN });
  expect(minted.error).toBeNull();
  expect(minted.data).toBe(true);

  // A wrong token deletes nothing; neither can a signed-out caller delete
  // an account outright.
  const wrong = await newClient().rpc("redeem_account_deletion", {
    p_token: "not-the-token-but-long-enough-to-try",
  });
  expect(wrong.error).toBeNull();
  expect(wrong.data).toBe(false);
  expect(await authUserGone(ada.userId)).toBe(false);
  const anonDelete = await newClient().rpc("delete_my_account");
  expect(anonDelete.error?.code).toBe("42501");
  expect(await authUserGone(ada.userId)).toBe(false);

  // Bola (signed in on the same phone, say) presents Ada's token: only
  // Ada's account goes.
  const redeemed = await bola.client.rpc("redeem_account_deletion", { p_token: TOKEN });
  expect(redeemed.error).toBeNull();
  expect(redeemed.data).toBe(true);
  await expectNothingLeft(ada.userId);
  expect(await authUserGone(bola.userId)).toBe(false);
  const bolasProfile = await bola.client.from("profiles").select("user_id");
  expect(bolasProfile.data).toEqual([{ user_id: bola.userId }]);
});

test("delete_my_account removes the signed-in account and all her rows in one step; a revoked token then redeems nothing", async () => {
  const chi = await signedUp("qw-sec-chi", "Chi");
  await seedHerData(chi);

  const minted = await chi.client.rpc("register_account_deletion_token", { p_token: TOKEN });
  expect(minted.data).toBe(true);
  const revoked = await chi.client.rpc("revoke_account_deletion_token", { p_token: TOKEN });
  expect(revoked.data).toBe(true);
  const afterRevoke = await newClient().rpc("redeem_account_deletion", { p_token: TOKEN });
  expect(afterRevoke.data).toBe(false);
  expect(await authUserGone(chi.userId)).toBe(false);

  const deleted = await chi.client.rpc("delete_my_account");
  expect(deleted.error).toBeNull();
  expect(deleted.data).toBe(true);
  await expectNothingLeft(chi.userId);
});

test("tokens are refused when malformed, and only their owner can register or revoke them", async () => {
  const dayo = await signedUp("qw-sec-dayo", "Dayo");
  const short = await dayo.client.rpc("register_account_deletion_token", { p_token: "short" });
  expect(short.error?.code).toBe("22023");
  const anonMint = await newClient().rpc("register_account_deletion_token", { p_token: TOKEN });
  expect(anonMint.error?.code).toBe("42501");

  const minted = await dayo.client.rpc("register_account_deletion_token", { p_token: TOKEN });
  expect(minted.data).toBe(true);
  // Another account cannot revoke Dayo's token by presenting it.
  const eve = await signedUp("qw-sec-eve", "Eve");
  const stolen = await eve.client.rpc("revoke_account_deletion_token", { p_token: TOKEN });
  expect(stolen.data).toBe(false);
  const redeemed = await newClient().rpc("redeem_account_deletion", { p_token: TOKEN });
  expect(redeemed.data).toBe(true);
  await expectNothingLeft(dayo.userId);
  expect(await authUserGone(eve.userId)).toBe(false);
});
