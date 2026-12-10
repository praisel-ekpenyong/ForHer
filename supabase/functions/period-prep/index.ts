// Period Prep daily job (issue #16): runs the shared cycle rules over each
// User's synced Logs and sends a discreet high-priority Web Push (VAPID)
// on her Period Prep date — nothing for an Irregular Cycle, nothing when
// Period Prep is off. This file is the thin Deno wrapper: Supabase reads,
// secrets, the real push sender and HTTP. The decision itself is the pure
// core in src/cycle/periodPrep.ts, which imports the frozen cycle rules
// (src/cycle/rules.ts) verbatim — nothing here re-implements them.
//
// "Now" is a parameter: POST {"now": "<ISO time>"} runs the job as of that
// moment (the daily pg_cron call in
// supabase/migrations/20261213000000_period_prep.sql sends the real now);
// without it, the real now is used. The endpoint requires the shared
// PERIOD_PREP_CRON_SECRET (x-period-prep-secret header) or the service-role
// key, so the test/ops "now" cannot be used by anyone else. See README.md
// in this directory for every environment variable and how to schedule it.
//
// Secrets (never commit values, only names — see README.md):
//   PERIOD_PREP_CRON_SECRET, VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY,
//   VAPID_SUBJECT (optional), plus the platform's SUPABASE_URL and
//   SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEYS.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
// web-push: setVapidDetails(subject, publicKey, privateKey), then
// sendNotification(subscription, payload, {urgency: "high"}).
// @ts-ignore -- the npm package ships no types Deno can resolve here; the calls below are the documented API.
import webpush from "web-push";
import {
  runPeriodPrepJob,
  type PeriodPrepUser,
  type PushSender,
} from "../../../src/cycle/periodPrep.ts";

function env(name: string): string | undefined {
  const value = Deno.env.get(name);
  return value === undefined || value === "" ? undefined : value;
}

/** The service-role key, from whichever env shape the platform provides. */
function serviceRoleKey(): string | undefined {
  const direct = env("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) return direct;
  const json = env("SUPABASE_SECRET_KEYS");
  if (!json) return undefined;
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    const key = parsed["default"] ?? parsed["service_role"];
    return typeof key === "string" && key !== "" ? key : undefined;
  } catch {
    return json;
  }
}

function authorized(request: Request): boolean {
  const sharedSecret = env("PERIOD_PREP_CRON_SECRET");
  if (sharedSecret && request.headers.get("x-period-prep-secret") === sharedSecret) return true;
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const role = serviceRoleKey();
  return Boolean(bearer && role && bearer === role);
}

interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

function vapidConfig(): VapidConfig | null {
  const publicKey = env("VAPID_PUBLIC_KEY");
  const privateKey = env("VAPID_PRIVATE_KEY");
  if (!publicKey || !privateKey) return null;
  return {
    subject: env("VAPID_SUBJECT") ?? "https://forherapp.pages.dev",
    publicKey,
    privateKey,
  };
}

/**
 * The real push sender, and the endpoints the push service reports as gone
 * (404/410): those rows are deleted after the run, so dead subscriptions do
 * not accumulate. Any other failure is reported by the core job and the
 * row stays for the next day.
 */
function createPushSender(config: VapidConfig): { sendPush: PushSender; goneEndpoints: Set<string> } {
  // @ts-ignore -- documented web-push API, see the import above.
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  const goneEndpoints = new Set<string>();
  const sendPush: PushSender = async (subscription, notification) => {
    try {
      // @ts-ignore -- documented web-push API, see the import above.
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: subscription.keys },
        JSON.stringify(notification),
        { urgency: "high", TTL: 60 * 60 * 24 },
      );
    } catch (error) {
      const status = (error as { statusCode?: unknown } | null)?.statusCode;
      if (status === 404 || status === 410) goneEndpoints.add(subscription.endpoint);
      throw error;
    }
  };
  return { sendPush, goneEndpoints };
}

type AdminClient = SupabaseClient;

interface ProfileRow {
  user_id: string;
  period_prep_on: boolean;
  typical_cycle_length: number | null;
  last_period_start: string | null;
}

interface SubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface LogRow {
  date: string;
  flow: string | null;
  removed: boolean;
}

/**
 * Every User who could be sent Period Prep today, with her synced Logs as
 * flow days (a removed day is no flow day), her Profile cycle answers and
 * her stored subscriptions. Read with the service role, bypassing RLS:
 * this is server-only code. Pilot-scale: if the pilot outgrows one
 * PostgREST page, page these reads.
 */
async function loadUsers(supabase: AdminClient): Promise<PeriodPrepUser[]> {
  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("user_id, period_prep_on, typical_cycle_length, last_period_start")
    .eq("period_prep_on", true);
  if (error) throw new Error(`profiles: ${error.message}`);

  const users: PeriodPrepUser[] = [];
  for (const profile of (profiles ?? []) as unknown as ProfileRow[]) {
    const userId = profile.user_id;
    const [{ data: subscriptions, error: subsError }, { data: logs, error: logsError }] = await Promise.all([
      supabase.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId),
      supabase.from("logs").select("date, flow, removed").eq("user_id", userId),
    ]);
    if (subsError) throw new Error(`push_subscriptions: ${subsError.message}`);
    if (logsError) throw new Error(`logs: ${logsError.message}`);
    users.push({
      userId,
      periodPrepOn: true,
      typicalCycleLength: profile.typical_cycle_length ?? null,
      lastPeriodStart: profile.last_period_start ?? null,
      flowDays: ((logs ?? []) as unknown as LogRow[])
        .filter((log) => !log.removed && log.flow !== null)
        .map((log) => log.date),
      subscriptions: ((subscriptions ?? []) as unknown as SubscriptionRow[]).map((row) => ({
        endpoint: row.endpoint,
        keys: { p256dh: row.p256dh, auth: row.auth },
      })),
    });
  }
  return users;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  try {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!authorized(request)) return json({ error: "unauthorized" }, 401);

    const supabaseUrl = env("SUPABASE_URL");
    const roleKey = serviceRoleKey();
    if (!supabaseUrl || !roleKey) return json({ error: "supabase_not_configured" }, 503);

    const vapid = vapidConfig();
    if (!vapid) return json({ error: "push_not_configured" }, 503);

    let now = new Date();
    try {
      const body = (await request.json().catch(() => null)) as { now?: unknown } | null;
      if (body?.now !== undefined) {
        if (typeof body.now !== "string") return json({ error: "invalid_now" }, 400);
        now = new Date(body.now);
        if (Number.isNaN(now.getTime())) return json({ error: "invalid_now" }, 400);
      }
    } catch {
      return json({ error: "invalid_body" }, 400);
    }

    const supabase = createClient(supabaseUrl, roleKey, { auth: { persistSession: false } });
    const users = await loadUsers(supabase);
    const { sendPush, goneEndpoints } = createPushSender(vapid);
    const result = await runPeriodPrepJob({ now, users, sendPush });

    if (goneEndpoints.size > 0) {
      // Best effort: a row that cannot be deleted is retried next run.
      await supabase.from("push_subscriptions").delete().in("endpoint", [...goneEndpoints]);
    }

    return json({
      now: now.toISOString(),
      users: users.length,
      sent: result.sent.length,
      failed: result.failures.length,
    });
  } catch (error) {
    console.error("period-prep job failed", error);
    return json({ error: "period_prep_failed" }, 500);
  }
});
