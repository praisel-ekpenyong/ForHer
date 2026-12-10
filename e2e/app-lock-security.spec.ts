import { expect, test } from "./fixtures.ts";
import { anotherSession, newClient, signedUp, type TestAccount } from "./support/accounts.ts";

// App Lock on the server (issue #14, ADR-0009), against real local Supabase
// Auth, talking the way a modified app could with only the public anon key.
// The database rules are tested in supabase/tests/app_lock.test.sql; these
// check them through real sign-ins and sessions.

test.describe.configure({ mode: "serial" });

interface Status {
  pin_set: boolean;
  session_trusted: boolean;
  retry_after_seconds: number;
}

async function status(account: TestAccount): Promise<Status> {
  const result = await account.client.rpc("app_lock_status");
  if (result.error) throw new Error(result.error.message);
  return result.data as Status;
}

async function rpc(account: TestAccount, fn: string, args: Record<string, string>): Promise<Record<string, unknown>> {
  const result = await account.client.rpc(fn, args);
  if (result.error) throw new Error(result.error.message);
  return result.data as Record<string, unknown>;
}

test("a PIN trusts only the session that set it; every new sign-in must enter it", async () => {
  const ada = await signedUp("lock-sessions", "Ada");
  const otherPhone = await anotherSession(ada, 1);

  expect(await status(ada)).toEqual({ pin_set: false, session_trusted: false, retry_after_seconds: 0 });
  expect(await rpc(ada, "set_pin", { new_pin: "135790" })).toEqual({ result: "ok" });

  expect(await status(ada)).toMatchObject({ pin_set: true, session_trusted: true });
  expect(await status(otherPhone)).toMatchObject({ pin_set: true, session_trusted: false });

  expect(await rpc(otherPhone, "verify_pin", { pin: "135790" })).toEqual({ result: "ok" });
  expect(await status(otherPhone)).toMatchObject({ session_trusted: true });

  // A token refresh keeps the session, and its trust.
  await otherPhone.client.auth.refreshSession();
  expect(await status(otherPhone)).toMatchObject({ session_trusted: true });

  // Signing in again is a new session, even on the same phone.
  const again = await anotherSession(ada, 2);
  expect(await status(again)).toMatchObject({ pin_set: true, session_trusted: false });
});

test("signing out ends the session's trust", async () => {
  const bisi = await signedUp("lock-signout", "Bisi");
  expect(await rpc(bisi, "set_pin", { new_pin: "246802" })).toEqual({ result: "ok" });
  const { data } = await bisi.client.auth.getSession();
  const tokens = data.session;
  if (!tokens) throw new Error("not signed in");

  await bisi.client.auth.signOut({ scope: "local" });

  // The ended session's tokens no longer reach anything, trusted or not.
  const stolen = newClient();
  const { error } = await stolen.auth.setSession({ access_token: tokens.access_token, refresh_token: tokens.refresh_token });
  const answer = error ? null : await stolen.rpc("app_lock_status");
  expect(error !== null || (answer?.data as Status | null)?.session_trusted !== true).toBe(true);
});

test("parallel guesses cannot get past the attempt limit", async () => {
  const chi = await signedUp("lock-parallel", "Chi");
  expect(await rpc(chi, "set_pin", { new_pin: "112233" })).toEqual({ result: "ok" });
  const guesser = await anotherSession(chi, 1);

  const answers = await Promise.all(
    Array.from({ length: 12 }, (_, n) => rpc(guesser, "verify_pin", { pin: String(n).padStart(6, "0") })),
  );

  expect(answers.filter((answer) => answer["result"] === "wrong")).toHaveLength(5);
  expect(answers.filter((answer) => answer["result"] === "locked")).toHaveLength(7);
  expect(answers.filter((answer) => answer["result"] === "ok")).toHaveLength(0);

  // Even the right PIN waits out the cooldown.
  const right = await rpc(guesser, "verify_pin", { pin: "112233" });
  expect(right["result"]).toBe("locked");
  expect(right["retry_after_seconds"]).toBeGreaterThan(0);
  expect(right["retry_after_seconds"]).toBeLessThanOrEqual(60);
  expect(await status(guesser)).toMatchObject({ session_trusted: false });

  // The count is for her account, so her own trusted session waits too.
  expect((await status(chi)).retry_after_seconds).toBeGreaterThan(0);
});

test("one User's PIN, attempts and trust never touch another's", async () => {
  const dayo = await signedUp("lock-dayo", "Dayo");
  const eve = await signedUp("lock-eve", "Eve");
  expect(await rpc(dayo, "set_pin", { new_pin: "975310" })).toEqual({ result: "ok" });

  expect(await status(eve)).toEqual({ pin_set: false, session_trusted: false, retry_after_seconds: 0 });
  expect(await rpc(eve, "verify_pin", { pin: "975310" })).toEqual({ result: "no-pin" });
  expect(await rpc(eve, "remove_pin", { current_pin: "975310" })).toEqual({ result: "no-pin" });
  expect(await status(dayo)).toMatchObject({ pin_set: true, session_trusted: true });

  // Neither table is reachable through the API.
  for (const table of ["app_lock", "trusted_sessions"]) {
    const { data } = await eve.client.schema("private" as "public").from(table).select("*");
    expect(data ?? []).toEqual([]);
  }
});

test("signed-out visitors can't try a PIN or read lock status", async () => {
  const anon = newClient();
  for (const [fn, args] of [
    ["verify_pin", { pin: "123456" }],
    ["app_lock_status", {}],
    ["set_pin", { new_pin: "123456" }],
    ["remove_pin", { current_pin: "123456" }],
  ] as const) {
    const { error } = await anon.rpc(fn, args);
    expect(error?.code, fn).toBe("42501");
  }
});

test("no answer or error ever repeats the PIN that was sent", async () => {
  const femi = await signedUp("lock-echo", "Femi");
  expect(await rpc(femi, "set_pin", { new_pin: "864213" })).toEqual({ result: "ok" });
  const guesser = await anotherSession(femi, 1);

  const sent = ["864299", "86421", "abcdef", "864213"];
  for (const pin of sent) {
    const result = await guesser.client.rpc("verify_pin", { pin });
    const said = JSON.stringify({ data: result.data as unknown, error: result.error });
    expect(said).not.toContain(pin);
  }
  const anon = await newClient().rpc("verify_pin", { pin: "864213" });
  expect(JSON.stringify(anon)).not.toContain("864213");
});
