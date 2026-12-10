import { createHash } from "node:crypto";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { expect, test } from "./fixtures.ts";
import { newClient, signedInWithoutProfile, signedUp, type TestAccount } from "./support/accounts.ts";

// Row-level security on Support Requests (issue #11; spec, "Security
// checks"): each User reads only her own requests, an online request's
// token is stored only as its hash, and nobody signed out can read, write
// or register one. These talk to local Supabase the way a modified app
// could, with only the public anon key.

test.describe.configure({ mode: "serial" });

interface SupportRequestRow {
  id: string;
  kind: string;
  recipient_member_ids: string[];
  location_attached: boolean;
  created_offline: boolean;
  token_hash: string | null;
  expires_at: string | null;
  created_at: string;
  user_id?: string;
}

/** An offline request: the shape sync pushes (supabase/migrations/…_support_requests.sql). */
const offlineRequest = (overrides: Partial<SupportRequestRow> = {}): SupportRequestRow => ({
  id: randomUUID(),
  kind: "call-me",
  recipient_member_ids: [randomUUID()],
  location_attached: false,
  created_offline: true,
  token_hash: null,
  expires_at: null,
  created_at: "2026-12-10T09:00:00Z",
  ...overrides,
});

function push(account: TestAccount, row: SupportRequestRow) {
  return account.client.from("support_requests").insert(row).select("id, token_hash, expires_at, created_offline");
}

/** Registers an online request the way the app does, and returns its token. */
async function registerOnline(account: TestAccount, overrides: Partial<SupportRequestRow> = {}) {
  const request = offlineRequest(overrides);
  const before = Date.now();
  const result = await account.client.rpc("create_support_request", {
    request_id: request.id,
    kind: request.kind,
    recipients: request.recipient_member_ids,
    location_attached: request.location_attached,
    sent_at: request.created_at,
    message_text: "I'm not feeling well. Could you bring me something to eat?",
  });
  return { request, result, after: Date.now(), before };
}

test("registering an online request returns an unguessable token and stores only its hash, expiring in 24 hours", async () => {
  const ada = await signedUp("support-reg-ada", "Ada");
  const { request, result, before, after } = await registerOnline(ada, { kind: "bring-food", location_attached: true });

  expect(result.error).toBeNull();
  const returned: unknown = result.data;
  const [registered] = z.array(z.object({ token: z.string(), expires_at: z.string() })).parse(returned);
  expect(registered?.token).toMatch(/^[0-9a-f]{64}$/);
  expect(registered?.token).not.toBe(request.recipient_member_ids[0]);

  const stored = await ada.client
    .from("support_requests")
    .select("kind, recipient_member_ids, location_attached, created_offline, token_hash, expires_at, request_text")
    .eq("id", request.id)
    .single<{
      kind: string;
      recipient_member_ids: string[];
      location_attached: boolean;
      created_offline: boolean;
      token_hash: string;
      expires_at: string;
      request_text: string;
    }>();
  // The sent text is kept for the Acknowledgement page (issue #12) — and
  // only the text: never the token, which is hash-only above.
  expect(stored.data?.request_text).toBe("I'm not feeling well. Could you bring me something to eat?");
  expect(stored.data?.kind).toBe("bring-food");
  expect(stored.data?.recipient_member_ids).toEqual(request.recipient_member_ids);
  expect(stored.data?.location_attached).toBe(true);
  expect(stored.data?.created_offline).toBe(false);
  expect(stored.data?.token_hash).not.toBe(registered?.token);
  expect(stored.data?.token_hash).toBe(createHash("sha256").update(registered?.token ?? "").digest("hex"));
  const expires = Date.parse(stored.data?.expires_at ?? "");
  expect(expires).toBeGreaterThan(before + 23 * 3_600_000);
  expect(expires).toBeLessThan(after + 25 * 3_600_000);
});

test("an account that has not finished sign-up cannot register a Support Request", async () => {
  const unfinished = await signedInWithoutProfile("support-unfinished");

  const { result } = await registerOnline(unfinished);

  expect(result.error?.code).toBe("42501");
  const stored = await unfinished.client.from("support_requests").select("id");
  expect(stored.data ?? []).toEqual([]);
});

test("one User cannot read, change or delete another User's Support Requests", async () => {
  const ada = await signedUp("support-ada", "Ada");
  const bisi = await signedUp("support-bisi", "Bisi");
  const adas = offlineRequest({ kind: "check-on-me" });
  expect((await push(ada, adas)).error).toBeNull();

  const everything = await bisi.client.from("support_requests").select("user_id, kind");
  expect(everything.error).toBeNull();
  expect(everything.data).toEqual([]);

  const change = await bisi.client.from("support_requests").update({ kind: "call-me" }).eq("user_id", ada.userId).select();
  expect(change.error?.code).toBe("42501");

  const remove = await bisi.client.from("support_requests").delete().eq("user_id", ada.userId).select();
  expect(remove.error?.code).toBe("42501");

  const asAda = await push(bisi, { ...offlineRequest(), user_id: ada.userId });
  expect(asAda.error?.code).toBe("42501");

  const hers = await ada.client.from("support_requests").select("kind").eq("id", adas.id);
  expect(hers.data).toEqual([{ kind: "check-on-me" }]);
});

test("the same request id in two accounts stays two separate rows", async () => {
  const chi = await signedUp("support-chi", "Chi");
  const dayo = await signedUp("support-dayo", "Dayo");
  const id = randomUUID();

  expect((await push(chi, offlineRequest({ id, kind: "call-me" }))).error).toBeNull();
  expect((await push(dayo, offlineRequest({ id, kind: "bring-pads" }))).error).toBeNull();

  expect((await chi.client.from("support_requests").select("kind")).data).toEqual([{ kind: "call-me" }]);
  expect((await dayo.client.from("support_requests").select("kind")).data).toEqual([{ kind: "bring-pads" }]);
});

test("signed-out visitors cannot read, push or register Support Requests", async () => {
  const anon = newClient();

  const read = await anon.from("support_requests").select("*");
  expect(read.data ?? []).toEqual([]);
  expect(read.error?.code).toBe("42501");

  const write = await anon.from("support_requests").insert(offlineRequest());
  expect(write.error?.code).toBe("42501");

  const registered = await anon.rpc("create_support_request", {
    request_id: randomUUID(),
    kind: "call-me",
    recipients: [randomUUID()],
    location_attached: false,
    sent_at: "2026-12-10T09:00:00Z",
    message_text: "Please call me when you can.",
  });
  expect(registered.error).not.toBeNull();
});

test("only well-formed Support Requests can be stored", async () => {
  const funmi = await signedUp("support-shape", "Funmi");
  const hash = "a".repeat(64);

  for (const bad of [
    offlineRequest({ kind: "circle-invite" }),
    offlineRequest({ recipient_member_ids: [] }),
    offlineRequest({ created_offline: true, token_hash: hash }),
    offlineRequest({ created_offline: true, expires_at: "2026-12-11T09:00:00Z" }),
    offlineRequest({ created_offline: false, token_hash: null, expires_at: null }),
    offlineRequest({ created_offline: false, token_hash: "not-a-sha256", expires_at: "2026-12-11T09:00:00Z" }),
    offlineRequest({ created_offline: false, token_hash: hash, expires_at: null }),
  ]) {
    expect((await push(funmi, bad)).error?.code, JSON.stringify(bad)).toBe("23514");
  }

  expect((await push(funmi, offlineRequest())).error).toBeNull();
});

test("a Medical Help Request is a well-formed Support Request, to every Circle Member at once (issue #13)", async () => {
  const funmi = await signedUp("support-medical", "Funmi");
  const medical = offlineRequest({
    kind: "medical-help",
    recipient_member_ids: [randomUUID(), randomUUID()],
    location_attached: true,
  });

  expect((await push(funmi, medical)).error).toBeNull();

  const hers = await funmi.client
    .from("support_requests")
    .select("kind, location_attached, recipient_member_ids")
    .eq("id", medical.id);
  expect(hers.data).toEqual([{
    kind: "medical-help",
    location_attached: true,
    recipient_member_ids: medical.recipient_member_ids,
  }]);
});

test("one token hash belongs to one request", async () => {
  const gbemi = await signedUp("support-token", "Gbemi");
  const hash = "b".repeat(64);

  const first = offlineRequest({ created_offline: false, token_hash: hash, expires_at: "2026-12-11T09:00:00Z" });
  expect((await push(gbemi, first)).error).toBeNull();

  const second = offlineRequest({ created_offline: false, token_hash: hash, expires_at: "2026-12-11T09:00:00Z" });
  expect((await push(gbemi, second)).error?.code).toBe("23505");
});
