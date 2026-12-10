import { defaultWording, type MessageKind } from "../circle/wording.ts";

/**
 * The public Acknowledgement page (issue #12; spec, module 5): what a Circle
 * Member with a smartphone sees when she taps the "On it" link in a Support
 * Request message. She has no ForHer account and shows nothing from the
 * User's health history: the server answers only for a valid, unexpired
 * token (supabaseAcknowledgementServer.ts), with the User's display name
 * and the discreet request text — and with nothing at all otherwise, so an
 * expired or unknown link looks exactly like any other guess.
 */
export interface AcknowledgementRequestInfo {
  /** The User's display name, as she set it. */
  displayName: string;
  /** The message as it was sent, without its link lines; null if none was stored. */
  requestText: string | null;
  /** The kind of Support Request, for the fallback wording below. */
  kind: MessageKind;
  /** Whether a Circle Member has already tapped "On it" for this request. */
  acknowledged: boolean;
}

/** The server, as the Acknowledgement page sees it: Supabase in the app, a fake in tests. */
export interface AcknowledgementServer {
  /** The request this token belongs to, or null when the token is unknown or expired. Throws when she can't be reached. */
  lookup(token: string): Promise<AcknowledgementRequestInfo | null>;
  /** Records the tap for this token, returning the request as `lookup` would; null like `lookup` for a dead token. */
  acknowledge(token: string): Promise<AcknowledgementRequestInfo | null>;
}

/**
 * The text the page shows. Requests registered online carry the exact text
 * that was sent (her wording for that Circle Member, or the usual one); a
 * request with none stored — made before the text was kept — falls back to
 * the usual discreet wording for its kind, which never mentions periods.
 */
export function requestTextFor(info: AcknowledgementRequestInfo): string {
  const sent = info.requestText?.trim() ?? "";
  if (sent) return sent;
  // kind is a MessageKind by construction: the server boundary validates
  // it against MESSAGE_KINDS, so no render-time re-check is needed (#61).
  return defaultWording(info.kind, null);
}
