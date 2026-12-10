import { z } from "zod";
import { backend, backendConfigured } from "../backend/backend.ts";
import { MESSAGE_KINDS } from "../circle/wording.ts";
import type { AcknowledgementRequestInfo, AcknowledgementServer } from "./acknowledgement.ts";

const Returned = z.array(
  z.object({
    display_name: z.string(),
    request_text: z.string().nullable(),
    kind: z.enum(MESSAGE_KINDS),
    acknowledged: z.boolean(),
  }),
);

/**
 * The Acknowledgement page's view of Supabase (…_acknowledgements.sql): two
 * token-only functions anyone may call, signed in or not. Both answer no
 * rows for an unknown or expired token — the page's neutral message — and
 * throw only when she cannot be reached at all, which the page shows the
 * same way: a Circle Member without a signal learns nothing either way.
 */
async function call(rpc: "get_acknowledgement_request" | "record_acknowledgement", token: string) {
  if (!backendConfigured) throw new Error("ForHer has no server in this preview");
  const result = await backend().rpc(rpc, { token });
  if (result.error) throw new Error(result.error.message);
  const returned: unknown = result.data;
  const [info] = Returned.parse(returned);
  if (!info) return null;
  return {
    displayName: info.display_name,
    requestText: info.request_text,
    kind: info.kind,
    acknowledged: info.acknowledged,
  } satisfies AcknowledgementRequestInfo;
}

export const supabaseAcknowledgementServer: AcknowledgementServer = {
  lookup: (token) => call("get_acknowledgement_request", token),
  acknowledge: (token) => call("record_acknowledgement", token),
};
