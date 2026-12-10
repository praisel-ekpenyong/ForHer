import { z } from "zod";
import { backend } from "../backend/backend.ts";
import { isRecordedSupportRequestKind } from "../support-requests/composer.ts";
import type { SupportRequestRecord, SupportRequestRegistrar } from "../support-requests/supportRequests.ts";
import { PULL_OVERLAP_MS, userIdToSync } from "./supabaseServer.ts";
import type { ServerSupportRequest, SupportRequestServer } from "./supportRequestSync.ts";

const Row = z.object({
  id: z.string(),
  kind: z.string(),
  recipient_member_ids: z.array(z.string()),
  location_attached: z.boolean(),
  created_offline: z.boolean(),
  token_hash: z.string().nullable(),
  expires_at: z.string().nullable(),
  created_at: z.string(),
  synced_at: z.string(),
});
type Row = z.infer<typeof Row>;

const COLUMNS =
  "id, kind, recipient_member_ids, location_attached, created_offline, token_hash, expires_at, created_at, synced_at";

function toRow(record: SupportRequestRecord) {
  return {
    id: record.id,
    kind: record.kind,
    recipient_member_ids: record.recipientMemberIds,
    location_attached: record.locationAttached,
    created_offline: record.createdOffline,
    token_hash: record.tokenHash,
    expires_at: record.expiresAt,
    created_at: record.createdAt,
  };
}

function fromRow(row: Row): ServerSupportRequest | null {
  if (!isRecordedSupportRequestKind(row.kind)) return null;
  return {
    id: row.id,
    kind: row.kind,
    recipientMemberIds: row.recipient_member_ids,
    locationAttached: row.location_attached,
    createdOffline: row.created_offline,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    syncedAt: row.synced_at,
  };
}

const Registered = z.array(z.object({ token: z.string().min(1), expires_at: z.string() }));

/**
 * Registering an online Support Request (supabase/migrations/…_support_requests.sql):
 * the server makes the "On it" token, returns it once for the message, and
 * keeps only its hash. Throws when she is signed out, has no Profile yet, or
 * the server can't be reached — sending then takes the offline path.
 */
export const supabaseSupportRequestRegistrar: SupportRequestRegistrar = {
  async register(request) {
    const result = await backend().rpc("create_support_request", {
      request_id: request.id,
      kind: request.kind,
      recipients: request.recipientMemberIds,
      location_attached: request.locationAttached,
      sent_at: request.createdAt,
      message_text: request.requestText,
    });
    if (result.error) throw new Error(result.error.message);
    const returned: unknown = result.data;
    const [registered] = Registered.parse(returned);
    if (!registered) throw new Error("The server returned no token for this request");
    return { token: registered.token, expiresAt: registered.expires_at };
  },
};

/**
 * Support Request sync's view of Supabase: her rows in `support_requests`
 * (supabase/migrations/…_support_requests.sql). Records are append-only, so
 * a push the server already has is ignored and a pull only ever adds.
 */
export const supabaseSupportRequestServer: SupportRequestServer = {
  userId: userIdToSync,

  async push(requests) {
    const rows = requests.map(toRow);
    const { error } = await backend()
      .from("support_requests")
      .upsert(rows, { onConflict: "user_id,id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  },

  async pullSince(cursor) {
    let query = backend().from("support_requests").select(COLUMNS).order("synced_at");
    if (cursor !== null) query = query.gt("synced_at", new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString());
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return z.array(Row).parse(data).flatMap((row): ServerSupportRequest[] => {
      const record = fromRow(row);
      return record ? [record] : [];
    });
  },
};
