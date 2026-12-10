import { expect, test } from "./fixtures.ts";
import { newClient, signedUp } from "./support/accounts.ts";
import { signInEmailTo, untilAnotherCodeCanBeSent } from "./support/mail.ts";

// What App Lock (issue #14, ADR-0009) relies on in real Supabase Auth: trust
// belongs to the session named by `session_id` in her access token, so that
// claim must be there, survive a token refresh, and differ for each sign-in.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function sessionIdIn(accessToken: string): unknown {
  const payload = accessToken.split(".")[1] ?? "";
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
  return claims["session_id"];
}

async function accessToken(client: ReturnType<typeof newClient>): Promise<string> {
  const { data } = await client.auth.getSession();
  if (!data.session) throw new Error("not signed in");
  return data.session.access_token;
}

test("each sign-in has its own session id, which a token refresh keeps", async () => {
  const ada = await signedUp("lock-probe", "Ada");

  const first = await accessToken(ada.client);
  const sessionId = sessionIdIn(first);
  expect(sessionId).toMatch(UUID);

  const { data: refreshed, error } = await ada.client.auth.refreshSession();
  expect(error).toBeNull();
  const afterRefresh = refreshed.session?.access_token ?? "";
  expect(afterRefresh).not.toBe(first);
  expect(sessionIdIn(afterRefresh)).toBe(sessionId);

  // The same User signing in again, as on another phone.
  const otherPhone = newClient();
  await untilAnotherCodeCanBeSent(ada.email);
  const { error: sendError } = await otherPhone.auth.signInWithOtp({ email: ada.email, options: { shouldCreateUser: false } });
  expect(sendError).toBeNull();
  const { code } = await signInEmailTo(ada.email, 1);
  const { error: verifyError } = await otherPhone.auth.verifyOtp({ email: ada.email, token: code, type: "email" });
  expect(verifyError).toBeNull();

  const otherSessionId = sessionIdIn(await accessToken(otherPhone));
  expect(otherSessionId).toMatch(UUID);
  expect(otherSessionId).not.toBe(sessionId);
});
