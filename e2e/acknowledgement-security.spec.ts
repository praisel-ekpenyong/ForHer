import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { expect, test } from "./fixtures.ts";
import { newClient, signedUp, type TestAccount } from "./support/accounts.ts";

// The Acknowledgement endpoint (issue #12; spec, "Security checks"): the
// public page's two token functions are the only way in. They answer a
// valid, unexpired token with the User's display name and the discreet
// request text — and every unknown, malformed or expired token, and every
// guess at an id, with the same no rows. The tables themselves stay
// closed to everyone signed out, and open to each User only for her own
// Acknowledgements. These talk to local Supabase the way a modified page
// could, with only the public anon key.

test.describe.configure({ mode: "serial" });

const Returned = z.array(
  z.object({
    display_name: z.string(),
    request_text: z.string().nullable(),
    kind: z.string(),
    acknowledged: z.boolean(),
  }),
);

async function addCircleMember(account: TestAccount, name: string): Promise<string> {
  const id = randomUUID();
  const { error } = await account.client.from("circle_members").upsert(
    {
      id,
      name,
      phone: "+2347037654321",
      channel: "whatsapp",
      wording: {},
      heads_up: false,
      removed: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,id" },
  );
  expect(error).toBeNull();
  return id;
}

/** Registers an online request the way the app does, and returns its request id and token. */
async function register(account: TestAccount, recipients: string[], kind = "bring-food") {
  const requestId = randomUUID();
  const result = await account.client.rpc("create_support_request", {
    request_id: requestId,
    kind,
    recipients,
    location_attached: false,
    sent_at: new Date().toISOString(),
    message_text: "I'm not feeling well. Could you bring me something to eat?",
  });
  expect(result.error).toBeNull();
  const [registered] = z.array(z.object({ token: z.string(), expires_at: z.string() })).parse(result.data);
  expect(registered?.token).toMatch(/^[0-9a-f]{64}$/);
  return { requestId, token: registered?.token ?? "" };
}

function lookup(client: TestAccount["client"], token: string) {
  return client.rpc("get_acknowledgement_request", { token });
}

function record(client: TestAccount["client"], token: string) {
  return client.rpc("record_acknowledgement", { token });
}

test("a valid token answers with only display name and request text, and the tap is recorded once, against request and member", async () => {
  const ada = await signedUp("ack-sec-onit", "Adaeze");
  const memberId = await addCircleMember(ada, "Ada");
  const { requestId, token } = await register(ada, [memberId]);
  const anon = newClient();

  const before = await lookup(anon, token);
  expect(before.error).toBeNull();
  expect(Returned.parse(before.data)).toEqual([{
    display_name: "Adaeze",
    request_text: "I'm not feeling well. Could you bring me something to eat?",
    kind: "bring-food",
    acknowledged: false,
  }]);

  const tapped = await record(anon, token);
  expect(tapped.error).toBeNull();
  expect(Returned.parse(tapped.data)).toMatchObject([{ display_name: "Adaeze", acknowledged: true }]);

  // Tapping again answers the same and records nothing new.
  const again = await record(anon, token);
  expect(again.error).toBeNull();
  expect(Returned.parse(again.data)).toMatchObject([{ acknowledged: true }]);
  expect(Returned.parse((await lookup(anon, token)).data)).toMatchObject([{ acknowledged: true }]);

  const hers = await ada.client
    .from("acknowledgements")
    .select("request_id, member_id, member_name")
    .single<{ request_id: string; member_id: string; member_name: string }>();
  expect(hers.error).toBeNull();
  expect(hers.data).toEqual({ request_id: requestId, member_id: memberId, member_name: "Ada" });
});

test("unknown, malformed and expired tokens all answer with no rows, from both functions", async () => {
  const ada = await signedUp("ack-sec-dead", "Adaeze");
  const memberId = await addCircleMember(ada, "Ada");
  const { token: validToken } = await register(ada, [memberId], "call-me");

  // A request whose 24 hours are up, inserted the way any client could
  // insert her own row: the server's clock, not the page's, decides expiry.
  const expiredToken = "b".repeat(64);
  const inserted = await ada.client.from("support_requests").insert({
    id: randomUUID(),
    kind: "call-me",
    recipient_member_ids: [memberId],
    location_attached: false,
    created_offline: false,
    token_hash: createHash("sha256").update(expiredToken).digest("hex"),
    expires_at: new Date(Date.now() - 60_000).toISOString(),
    created_at: new Date(Date.now() - 25 * 3_600_000).toISOString(),
    request_text: "Please call me when you can.",
  });
  expect(inserted.error).toBeNull();

  const anon = newClient();
  for (const dead of ["f".repeat(64), "not-a-token", "", expiredToken, validToken.toUpperCase()]) {
    const seen = await lookup(anon, dead);
    expect(seen.error, dead).toBeNull();
    expect(seen.data, dead).toEqual([]);
    const tapped = await record(anon, dead);
    expect(tapped.error, dead).toBeNull();
    expect(tapped.data, dead).toEqual([]);
  }

  // Guessing recorded nothing, not even for the expired request.
  const hers = await ada.client.from("acknowledgements").select("id");
  expect(hers.data ?? []).toEqual([]);
});

test("the tables stay closed: signed out reads nothing and writes nothing; another User reads none of hers", async () => {
  const ada = await signedUp("ack-sec-tables-ada", "Adaeze");
  const bisi = await signedUp("ack-sec-tables-bisi", "Bisi");
  const memberId = await addCircleMember(ada, "Ada");
  const { requestId, token } = await register(ada, [memberId], "call-me");
  expect((await record(newClient(), token)).error).toBeNull();

  const anon = newClient();
  const anonRead = await anon.from("acknowledgements").select("*");
  expect(anonRead.data ?? []).toEqual([]);
  expect(anonRead.error?.code).toBe("42501");

  const anonWrite = await anon.from("acknowledgements").insert({
    user_id: ada.userId,
    request_id: requestId,
    member_id: memberId,
    member_name: "Ada",
  });
  expect(anonWrite.error?.code).toBe("42501");

  const bisiRead = await bisi.client.from("acknowledgements").select("request_id, member_name");
  expect(bisiRead.error).toBeNull();
  expect(bisiRead.data).toEqual([]);

  const bisiWrite = await bisi.client.from("acknowledgements").insert({
    request_id: requestId,
    member_id: memberId,
    member_name: "Ada",
  });
  expect(bisiWrite.error?.code).toBe("42501");

  // Hers is untouched by all of that: exactly the one real tap.
  const hers = await ada.client.from("acknowledgements").select("request_id, member_name");
  expect(hers.data).toEqual([{ request_id: requestId, member_name: "Ada" }]);
});

test("the functions take a token and nothing else: ids guessed at targeting measures read and record nothing", async () => {
  const ada = await signedUp("ack-sec-guess-ada", "Adaeze");
  const bisi = await signedUp("ack-sec-guess-bisi", "Bisi");
  const adasMember = await addCircleMember(ada, "Ada");
  const { requestId } = await register(ada, [adasMember], "check-on-me");
  const { requestId: bisisRequest } = await register(bisi, [randomUUID()], "call-me");

  const anon = newClient();
  for (const guess of [requestId, bisisRequest, adasMember, ada.userId]) {
    expect((await lookup(anon, guess)).data).toEqual([]);
    expect((await record(anon, guess)).data).toEqual([]);
  }

  // Aiming a call at Bisi's request by naming it is not a call the server
  // offers at all — and it records nothing anywhere.
  const aimed = await anon.rpc("record_acknowledgement", { token: "f".repeat(64), request_id: bisisRequest });
  expect(aimed.error).not.toBeNull();
  expect((await ada.client.from("acknowledgements").select("id")).data ?? []).toEqual([]);
  expect((await bisi.client.from("acknowledgements").select("id")).data ?? []).toEqual([]);
});
