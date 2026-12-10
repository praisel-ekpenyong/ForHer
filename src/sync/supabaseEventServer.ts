import { backend } from "../backend/backend.ts";
import type { EventServer } from "./eventSync.ts";
import { userIdToSync } from "./supabaseServer.ts";

/**
 * Sync's view of Supabase for pilot events (issue #20): her rows in
 * `events` (supabase/migrations/20261217000000_pilot_events.sql). The phone
 * sends only the event's id (made on the phone), its closed-enum name and
 * when it happened; `user_id` takes its default (auth.uid()), so an event
 * can only ever land on her own account. A re-push of an event the server
 * already has is ignored, by id.
 */
export const supabaseEventServer: EventServer = {
  userId: userIdToSync,

  async push(events) {
    if (events.length === 0) return;
    const rows = events.map((event) => ({
      id: event.id,
      event_name: event.eventName,
      occurred_at: event.occurredAt,
    }));
    const { error } = await backend().from("events").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  },
};
