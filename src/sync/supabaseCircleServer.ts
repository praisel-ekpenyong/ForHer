import { z } from "zod";
import { backend } from "../backend/backend.ts";
import { CHANNELS } from "../circle/links.ts";
import { nigerianMobile } from "../circle/phone.ts";
import { isMessageKind, type Wording } from "../circle/wording.ts";
import type { CircleServer, ServerCircleMember } from "./circleSync.ts";
import { PULL_OVERLAP_MS } from "./supabaseServer.ts";

const Row = z.object({
  id: z.string(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  channel: z.enum(CHANNELS).nullable(),
  wording: z.record(z.string(), z.string()),
  heads_up: z.boolean(),
  removed: z.boolean(),
  updated_at: z.string(),
  synced_at: z.string(),
});
type Row = z.infer<typeof Row>;

const COLUMNS = "id, name, phone, channel, wording, heads_up, removed, updated_at, synced_at";

/** Her own wording, keeping only message kinds this version of ForHer knows. */
function wordingFrom(stored: Record<string, string>): Wording {
  return Object.fromEntries(Object.entries(stored).filter(([kind]) => isMessageKind(kind)));
}

function fromRow(row: Row): ServerCircleMember {
  const phone = row.phone === null ? null : nigerianMobile(row.phone);
  const details =
    row.removed || row.name === null || phone === null || row.channel === null
      ? null
      : { name: row.name, phone, channel: row.channel, wording: wordingFrom(row.wording), headsUp: row.heads_up };
  return { id: row.id, details, updatedAt: row.updated_at, syncedAt: row.synced_at };
}

/**
 * Circle Member sync's view of Supabase: her rows in `circle_members`
 * (supabase/migrations/…_circle_members.sql), which keeps the most recent
 * edit and holds no details for a removed Circle Member.
 */
export const supabaseCircleServer: CircleServer = {
  async userId() {
    const { data } = await backend().auth.getSession();
    return data.session?.user.id ?? null;
  },

  async push(members) {
    const rows = members.map(({ id, details, updatedAt }) => ({
      id,
      name: details?.name ?? null,
      phone: details?.phone ?? null,
      channel: details?.channel ?? null,
      wording: details?.wording ?? {},
      heads_up: details?.headsUp ?? false,
      removed: details === null,
      updated_at: updatedAt,
    }));
    const { error } = await backend().from("circle_members").upsert(rows, { onConflict: "user_id,id" });
    if (error) throw new Error(error.message);
  },

  async pullSince(cursor) {
    let query = backend().from("circle_members").select(COLUMNS).order("synced_at");
    if (cursor !== null) query = query.gt("synced_at", new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString());
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return z.array(Row).parse(data).map(fromRow);
  },
};
