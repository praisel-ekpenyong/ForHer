import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PILOT_EVENT_NAMES } from "../src/events/events.ts";

/**
 * The pilot events schema (issue #20) must prove its own privacy claim:
 * the `events` table has exactly id / user_id / event_name / occurred_at —
 * no health or detail column exists to fill. The expected names below are
 * the issue's list, written out independently of the app code.
 */
const EXPECTED_EVENTS = [
  "onboarding-completed",
  "circle-member-added",
  "circle-invite-sent",
  "support-request-sent:call-me",
  "support-request-sent:check-on-me",
  "support-request-sent:bring-food",
  "support-request-sent:bring-pads",
  "support-request-sent:medical-help",
  "acknowledgement-received",
  "comfort-mode-opened",
  "period-prep-opened",
  "doctor-report-generated",
  "quick-wipe",
  "plus-interest-tapped",
];

const sql = readFileSync(
  join(process.cwd(), "supabase", "migrations", "20261217000000_pilot_events.sql"),
  "utf8",
);
const tableBlock = /create table public\.events \(([\s\S]*?)\n\);/.exec(sql)?.[1] ?? "";

describe("Pilot events migration (issue #20)", () => {
  it("the app's closed enum is exactly the issue's event list", () => {
    expect([...PILOT_EVENT_NAMES].sort()).toEqual([...EXPECTED_EVENTS].sort());
  });

  it("the events table has no health or detail column — only id, user_id, event_name, occurred_at", () => {
    expect(tableBlock).toContain("id uuid");
    expect(tableBlock).toContain("user_id uuid");
    expect(tableBlock).toContain("event_name text");
    expect(tableBlock).toContain("occurred_at timestamptz");
    const uncommented = tableBlock
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .toLowerCase();
    for (const forbidden of ["detail", "pain", "pain_score", "flow", "symptom_ids", "mood", "notes", "location", "phone", "request_text", "member_name", "name"]) {
      expect(uncommented, `events must have no ${forbidden} column`).not.toMatch(new RegExp(`^\\s+${forbidden}\\s`, "m"));
    }
  });

  it("the server enforces the same closed enum, with the Support Request kind inside the value", () => {
    for (const name of EXPECTED_EVENTS) {
      expect(sql, `missing event ${name}`).toContain(`'${name}'`);
    }
  });

  it("user_id is her auth user id, cascading, so Quick Wipe (issue #18) removes her events", () => {
    expect(tableBlock).toContain("references auth.users (id) on delete cascade");
    const wipe = readFileSync(
      join(process.cwd(), "supabase", "migrations", "20261216000000_quick_wipe.sql"),
      "utf8",
    );
    expect(wipe).toContain("'public.events'");
  });

  it("RLS: she inserts and reads only her own, a Profile is required to insert, anon gets nothing, and nobody updates or deletes", () => {
    expect(sql).toContain("alter table public.events enable row level security");
    expect(sql).toContain("revoke all on table public.events from anon, authenticated");
    expect(sql).toContain("grant insert (id, event_name, occurred_at) on table public.events to authenticated");
    expect(sql).toContain("grant select on table public.events to authenticated");
    expect(sql).not.toMatch(/grant (update|delete)[^;]*on table public\.events/);
    expect(sql).toContain("for insert");
    expect(sql).toContain("exists (select 1 from public.profiles");
  });

  it("the saved pilot-metric views are analyst-only (service_role), never granted to anon or authenticated", () => {
    for (const view of [
      "pilot_metric_circle_member_added",
      "pilot_metric_support_request_sent",
      "pilot_metric_acknowledged",
      "pilot_metric_logging_cycle_3",
    ]) {
      expect(sql, `missing view ${view}`).toContain(`create view public.${view}`);
      expect(sql).toContain(`grant select on table public.${view} to service_role`);
      expect(sql).not.toMatch(new RegExp(`grant select on table public\\.${view} to (anon|authenticated)`));
    }
  });
});
