import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "./fixtures.ts";
import { newClient, serviceClient, signedInWithoutProfile, signedUp } from "./support/accounts.ts";

// Row-level security on pilot events and the saved pilot metrics (issue #20):
// she reads and adds only her own events, the server refuses anything
// outside the closed enum, signed-out gets nothing, and the cross-User
// metric views answer only the service role.

test.describe.configure({ mode: "serial" });

const now = () => new Date().toISOString();

test("she adds and reads only her own events; another User, a foreign user_id, and signed-out are refused", async () => {
  const ada = await signedUp("events-ada", "Ada");
  const bisi = await signedUp("events-bisi", "Bisi");

  const mine = await ada.client
    .from("events")
    .insert({ event_name: "comfort-mode-opened", occurred_at: now() })
    .select("event_name, user_id")
    .single();
  expect(mine.error).toBeNull();
  expect(mine.data).toEqual({ event_name: "comfort-mode-opened", user_id: ada.userId });

  // The other User reads nothing of hers.
  const hers = await bisi.client.from("events").select("*");
  expect(hers.error).toBeNull();
  expect(hers.data).toEqual([]);

  // Writing as someone else is refused (her user_id is never hers to name).
  const forged = await ada.client.from("events").insert({ user_id: bisi.userId, event_name: "comfort-mode-opened", occurred_at: now() });
  expect(forged.error?.code).toBe("42501");

  // Signed out: nothing read, nothing written.
  const anon = newClient();
  expect((await anon.from("events").select("*")).error?.code).toBe("42501");
  expect((await anon.from("events").insert({ event_name: "comfort-mode-opened", occurred_at: now() })).error?.code).toBe("42501");

  // An unfinished account (no Profile, no consent) stores nothing.
  const unfinished = await signedInWithoutProfile("events-unfinished");
  const refused = await unfinished.client.from("events").insert({ event_name: "onboarding-completed", occurred_at: now() });
  expect(refused.error?.code).toBe("42501");
});

test("the server refuses names outside the closed enum, and rows are never updated or deleted by a User", async () => {
  const ada = await signedUp("events-enum", "Ada");

  for (const bad of ["pain-logged", "support-request-sent:bogus", "support-request-sent:", "flow: heavy"]) {
    const refused = await ada.client.from("events").insert({ event_name: bad, occurred_at: now() });
    expect(refused.error?.code, bad).toBe("23514");
  }

  const inserted = await ada.client
    .from("events")
    .insert({ event_name: "period-prep-opened", occurred_at: now() })
    .select("id")
    .single();
  expect(inserted.error).toBeNull();
  const id = inserted.data?.id as string;

  expect((await ada.client.from("events").update({ event_name: "comfort-mode-opened" }).eq("id", id)).error?.code).toBe("42501");
  expect((await ada.client.from("events").delete().eq("id", id)).error?.code).toBe("42501");

  // Still exactly the one row she added, untouched.
  const rows = await ada.client.from("events").select("event_name");
  expect(rows.data).toEqual([{ event_name: "period-prep-opened" }]);
});

interface MetricRow {
  metric: string;
  numerator: number;
  denominator: number;
  percent: number | null;
}

async function metric(view: string): Promise<MetricRow> {
  const { data, error } = await serviceClient().from(view).select("*").single<MetricRow>();
  expect(error, view).toBeNull();
  return data as MetricRow;
}

test("the saved pilot metrics move with seeded behaviour, and answer only the service role", async () => {
  const views = [
    "pilot_metric_circle_member_added",
    "pilot_metric_support_request_sent",
    "pilot_metric_acknowledged",
    "pilot_metric_logging_cycle_3",
  ] as const;

  // Analyst-only: a signed-in User and a signed-out caller are refused.
  const ada = await signedUp("metrics-ada", "Ada");
  for (const view of views) {
    expect((await ada.client.from(view).select("*")).error, view).not.toBeNull();
    expect((await newClient().from(view).select("*")).error, view).not.toBeNull();
  }

  const before = new Map<string, MetricRow>();
  for (const view of views) before.set(view, await metric(view));

  // One User who added a Circle Member, sent a Support Request (kind in the
  // event name), was acknowledged on that link-carrying request, and logged
  // into a third period (three period starts: flow days >10 days apart).
  const seeded = await ada.client.from("events").insert([
    { event_name: "circle-member-added", occurred_at: now() },
    { event_name: "support-request-sent:call-me", occurred_at: now() },
  ]);
  expect(seeded.error).toBeNull();

  const requestId = randomUUID();
  const request = await ada.client.from("support_requests").insert({
    id: requestId,
    kind: "call-me",
    recipient_member_ids: [randomUUID()],
    location_attached: false,
    created_offline: false,
    token_hash: createHash("sha256").update(randomUUID()).digest("hex"),
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    created_at: now(),
  });
  expect(request.error).toBeNull();
  const ack = await serviceClient().from("acknowledgements").insert({ user_id: ada.userId, request_id: requestId });
  expect(ack.error).toBeNull();

  const flowDays = ["2026-01-01", "2026-01-02", "2026-01-20", "2026-01-21", "2026-02-10"];
  const logs = await ada.client.from("logs").insert(
    flowDays.map((date) => ({
      id: randomUUID(),
      date,
      flow: "medium",
      removed: false,
      updated_at: now(),
    })),
  );
  expect(logs.error).toBeNull();

  // Each numerator grows by at least her contribution (other specs run
  // alongside this one and may add their own), denominators only grow, and
  // every percent is the honest quotient of its own returned counts.
  for (const view of views) {
    const after = await metric(view);
    const prior = before.get(view);
    if (!prior) throw new Error(`missing before-row for ${view}`);
    expect(after.numerator, view).toBeGreaterThanOrEqual(prior.numerator + 1);
    expect(after.denominator, view).toBeGreaterThanOrEqual(prior.denominator);
    const expected = after.denominator === 0
      ? null
      : Math.round((1000.0 * after.numerator) / after.denominator) / 10;
    expect(after.percent === null ? null : after.percent, view).toBe(expected);
  }
});
