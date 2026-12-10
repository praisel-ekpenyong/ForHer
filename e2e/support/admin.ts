import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";

// A privileged client for the local stack only (issue #18): proving that no
// row referencing a deleted User remains in any table needs to see rows
// row-level security would hide from every ordinary client. The local
// stack's service-role key is a public demo key (`supabase status`), never
// a production secret; it is read from the environment or the CLI, never
// committed.

const env = loadEnv("e2e", process.cwd(), "VITE_");
const url = env["VITE_SUPABASE_URL"] ?? "";

let cached: ReturnType<typeof createAdminClient> | undefined;

function localServiceRoleKey(): string {
  const fromEnv = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (fromEnv) return fromEnv;
  const output = execFileSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
    encoding: "utf8",
    cwd: process.cwd(),
  });
  for (const line of output.split("\n")) {
    // `supabase status -o env` quotes its values.
    if (line.startsWith("SERVICE_ROLE_KEY="))
      return line.slice("SERVICE_ROLE_KEY=".length).trim().replace(/^"|"$/g, "");
  }
  return "";
}

function createAdminClient() {
  return createClient(url, localServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function adminClient() {
  cached ??= createAdminClient();
  return cached;
}

/**
 * Every User-owned table exposed through the API. App Lock's private
 * tables are not (by design); they are covered by the cascade foreign keys
 * and the enumerated deletion in 20261216000000_quick_wipe.sql. staff_audit
 * (issue #19) has no `user_id` column — it references her by
 * target_user_id / staff_user_id — so it is counted separately below:
 * Quick Wipe deletes those rows too, so no row referencing her remains
 * anywhere (#61).
 */
export const USER_OWNED_TABLES = [
  "profiles",
  "preferences",
  "circle_members",
  "logs",
  "custom_symptoms",
  "support_requests",
  "acknowledgements",
  "push_subscriptions",
  "support_staff",
  // Pilot events (issue #20): enumerated by private.delete_user_data like
  // every other User-owned table, so a wipe must leave none behind.
  "events",
] as const;

/**
 * How many rows still reference `userId`, per table the stack has actually
 * built. A table the running stack predates (null) is skipped, not hidden:
 * locally that is push_subscriptions; on a full `pnpm db:reset` every
 * table is counted.
 */
export async function rowsReferencing(userId: string): Promise<Record<string, number | null>> {
  const admin = adminClient();
  const counts: Record<string, number | null> = {};
  for (const table of USER_OWNED_TABLES) {
    const { data, error } = await admin.from(table).select("user_id").eq("user_id", userId);
    if (error && (error.code === "PGRST205" || error.message.includes("does not exist"))) {
      counts[table] = null;
    } else if (error) {
      throw error;
    } else {
      counts[table] = data.length;
    }
  }
  const audit = await admin
    .from("staff_audit")
    .select("id")
    .or(`target_user_id.eq.${userId},staff_user_id.eq.${userId}`);
  if (audit.error && (audit.error.code === "PGRST205" || audit.error.message.includes("does not exist"))) {
    counts["staff_audit"] = null;
  } else if (audit.error) {
    throw audit.error;
  } else {
    counts["staff_audit"] = audit.data.length;
  }
  return counts;
}

/** Whether her auth user is gone (what the server deletions ultimately do). */
export async function authUserGone(userId: string): Promise<boolean> {
  const { error } = await adminClient().auth.admin.getUserById(userId);
  return error !== null;
}
