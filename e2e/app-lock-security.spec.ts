import { randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.ts";
import { newClient, signedUp, type TestAccount } from "./support/accounts.ts";
import { signInEmailTo, untilAnotherCodeCanBeSent } from "./support/mail.ts";

// App Lock on the server (issue #14): these talk to local Supabase the way a
// modified app could, with only the public anon key. The PIN is checked
// there, stored as a slow hash she can never read back, wrong tries lock
// her out there, and a new-device session reads no Logs until the PIN
// unlocks it — none of this depends on the UI.

test.describe.configure({ mode: "serial" });

interface PinAnswer {
  ok?: boolean;
  has_pin?: boolean;
  locked?: boolean;
  attempts_remaining?: number;
  locked_until?: string | null;
  device_known?: boolean;
  unlocked?: boolean;
}

async function rpcPin(account: TestAccount, fn: string, args: Record<string, unknown>) {
  const result = await account.client.rpc(fn, args);
  return { data: result.data as PinAnswer | null, error: result.error };
}

async function addLog(account: TestAccount, date: string) {
  return account.client.from("logs").insert({
    id: randomUUID(), date, flow: "medium", updated_at: new Date().toISOString(),
  });
}

/**
 * The same account signed in again, on a fresh client: a new sign-in
 * session, as on a new phone. `emailsSoFar` is how many codes she was
 * already sent (sign-up sent one).
 */
async function freshSession(email: string, emailsSoFar: number): Promise<TestAccount> {
  const client = newClient();
  await untilAnotherCodeCanBeSent(email);
  const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) throw error;
  const { code } = await signInEmailTo(email, emailsSoFar);
  const { data, error: verifyError } = await client.auth.verifyOtp({ email, token: code, type: "email" });
  if (verifyError || !data.user) throw verifyError ?? new Error("no user");
  return { client, userId: data.user.id, email };
}

const DEVICE_A = "test-device-a";
const DEVICE_B = "test-device-b";

test("the PIN hash is never readable, and the Profile has gained no PIN columns", async () => {
  const ada = await signedUp("pin-hash", "Ada");

  const set = await rpcPin(ada, "set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_A });
  expect(set.error).toBeNull();
  expect(set.data?.has_pin).toBe(true);

  const stolen = await ada.client.from("app_lock_credentials").select("*");
  expect(stolen.error).not.toBeNull();
  expect(stolen.data).toBeNull();

  const profile = await ada.client.from("profiles").select("*").single<Record<string, unknown>>();
  // Exact column set, PIN columns included would fail here. The two cycle
  // columns are issue #5's (…_logs_and_cycle_info.sql) and period_prep_on is
  // issue #16's (…_period_prep.sql), not App Lock's.
  expect(Object.keys(profile.data ?? {}).sort()).toEqual(
    [
      "adult_confirmed", "consent_given_at", "consent_version", "created_at", "display_name",
      "last_period_start", "period_prep_on", "typical_cycle_length", "updated_at", "user_id",
      "year_of_birth",
    ],
  );
});

test("a new-device session cannot read Logs until the PIN is entered on the server", async () => {
  const ada = await signedUp("pin-newdevice", "Ada");
  expect((await addLog(ada, "2026-12-10")).error).toBeNull();

  await rpcPin(ada, "set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_A });
  // The phone that set the PIN keeps reading, in its own session.
  expect((await ada.client.from("logs").select("date")).data).toEqual([{ date: "2026-12-10" }]);

  const newPhone = await freshSession(ada.email, 1);
  const status = await rpcPin(newPhone, "app_lock_status", { p_device_id: DEVICE_B });
  expect(status.data).toMatchObject({ has_pin: true, device_known: false, unlocked: false });

  // Not just the UI: the server returns nothing, and refuses a new Log.
  // The day is a past one, distinct from the logged one, so the refusal can
  // only be the App Lock gate: not the future-day trigger (#5) and not the
  // one-row-per-day uniqueness.
  expect((await newPhone.client.from("logs").select("date")).data).toEqual([]);
  expect((await addLog(newPhone, "2026-12-09")).error?.code).toBe("42501");

  const wrong = await rpcPin(newPhone, "verify_app_lock_pin", { p_pin: "9999", p_device_id: DEVICE_B });
  expect(wrong.data).toMatchObject({ ok: false, locked: false, attempts_remaining: 4 });
  expect((await newPhone.client.from("logs").select("date")).data).toEqual([]);

  const right = await rpcPin(newPhone, "verify_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_B });
  expect(right.data).toMatchObject({ ok: true });
  expect((await newPhone.client.from("logs").select("date")).data).toEqual([{ date: "2026-12-10" }]);

  const knownNow = await rpcPin(newPhone, "app_lock_status", { p_device_id: DEVICE_B });
  expect(knownNow.data).toMatchObject({ device_known: true, unlocked: true });
});

test("five wrong tries lock her out on the server, and even the correct PIN is refused while locked", async () => {
  const bisi = await signedUp("pin-lockout", "Bisi");
  await rpcPin(bisi, "set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_A });

  const fresh = await freshSession(bisi.email, 1);
  let last: PinAnswer | null = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const answer = await rpcPin(fresh, "verify_app_lock_pin", { p_pin: "9999", p_device_id: DEVICE_B });
    expect(answer.error).toBeNull();
    last = answer.data;
    if (attempt < 5) expect(last).toMatchObject({ ok: false, locked: false, attempts_remaining: 5 - attempt });
  }
  expect(last).toMatchObject({ ok: false, locked: true, attempts_remaining: 0 });
  const lockedUntil = Date.parse(last?.locked_until ?? "");
  expect(lockedUntil).toBeGreaterThan(Date.now());
  expect(lockedUntil).toBeLessThan(Date.now() + 16 * 60_000);

  const correctWhileLocked = await rpcPin(fresh, "verify_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_B });
  expect(correctWhileLocked.data).toMatchObject({ ok: false, locked: true, attempts_remaining: 0 });

  const status = await rpcPin(fresh, "app_lock_status", { p_device_id: DEVICE_B });
  expect(status.data).toMatchObject({ has_pin: true, locked: true, attempts_remaining: 0, unlocked: false });
});

test("changing the PIN needs the current one, and the old PIN stops working", async () => {
  const chi = await signedUp("pin-change", "Chi");
  await rpcPin(chi, "set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_A });

  const wrongChange = await rpcPin(chi, "change_app_lock_pin", {
    p_current_pin: "9999", p_new_pin: "2468", p_device_id: DEVICE_A,
  });
  expect(wrongChange.error?.hint).toBe("wrong_pin");

  const changed = await rpcPin(chi, "change_app_lock_pin", {
    p_current_pin: "1234", p_new_pin: "2468", p_device_id: DEVICE_A,
  });
  expect(changed.error).toBeNull();

  const fresh = await freshSession(chi.email, 1);
  const oldPin = await rpcPin(fresh, "verify_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_B });
  expect(oldPin.data).toMatchObject({ ok: false, attempts_remaining: 4 });
  const newPin = await rpcPin(fresh, "verify_app_lock_pin", { p_pin: "2468", p_device_id: DEVICE_B });
  expect(newPin.data).toMatchObject({ ok: true });
});

test("removing the PIN needs the current one, and then a new session reads Logs with no PIN", async () => {
  const dayo = await signedUp("pin-remove", "Dayo");
  expect((await addLog(dayo, "2026-12-10")).error).toBeNull();
  await rpcPin(dayo, "set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_A });

  const wrongRemove = await rpcPin(dayo, "remove_app_lock_pin", { p_current_pin: "9999", p_device_id: DEVICE_A });
  expect(wrongRemove.error?.hint).toBe("wrong_pin");

  const removed = await rpcPin(dayo, "remove_app_lock_pin", { p_current_pin: "1234", p_device_id: DEVICE_A });
  expect(removed.error).toBeNull();
  expect(removed.data).toMatchObject({ has_pin: false });

  const fresh = await freshSession(dayo.email, 1);
  const status = await rpcPin(fresh, "app_lock_status", { p_device_id: DEVICE_B });
  expect(status.data).toMatchObject({ has_pin: false });
  expect((await fresh.client.from("logs").select("date")).data).toEqual([{ date: "2026-12-10" }]);
});

test("the server refuses a PIN that is not 4 to 6 digits, and a second set PIN", async () => {
  const eve = await signedUp("pin-format", "Eve");

  for (const pin of ["123", "1234567", "12a4"]) {
    const result = await rpcPin(eve, "set_app_lock_pin", { p_pin: pin, p_device_id: DEVICE_A });
    expect(result.error?.hint).toBe("invalid_pin");
  }

  await rpcPin(eve, "set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_A });
  const again = await rpcPin(eve, "set_app_lock_pin", { p_pin: "5678", p_device_id: DEVICE_A });
  expect(again.error?.hint).toBe("pin_already_set");
});

test("signed-out visitors cannot set, verify or ask about a PIN", async () => {
  const outsider = newClient();

  for (const [fn, args] of [
    ["app_lock_status", { p_device_id: DEVICE_B }],
    ["set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_B }],
    ["verify_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_B }],
  ] as const) {
    const result = await outsider.rpc(fn, args);
    expect(result.error?.code).toBe("42501");
  }
});

test("one User's unlocked session still cannot read another User's Logs", async () => {
  const ada = await signedUp("pin-owner-a", "Ada");
  const bisi = await signedUp("pin-owner-b", "Bisi");
  expect((await addLog(ada, "2026-12-10")).error).toBeNull();
  await rpcPin(bisi, "set_app_lock_pin", { p_pin: "1234", p_device_id: DEVICE_B });

  const adas = await bisi.client.from("logs").select("date").eq("user_id", ada.userId);
  expect(adas.data).toEqual([]);
});
