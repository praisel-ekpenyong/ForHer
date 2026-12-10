import type { Channel } from "../circle/links.ts";
import { messageLink } from "../circle/links.ts";
import type { NigerianMobile } from "../circle/phone.ts";
import { messageText, type MessageKind, type Wording } from "../circle/wording.ts";
import type { Position } from "../location/location.ts";

/**
 * The Support Request composer (spec, module 3; ADR-0008; issue #11). Pure:
 * it takes a kind, the recipients, her wording preferences, an optional
 * location and whether she is online, and returns the outbound links (with
 * the message in each) for Dispatch to open. One link per recipient, each by
 * that Circle Member's own channel — except offline, when everything goes by
 * SMS on her airtime and no message carries an "On it" link.
 *
 * The Medical Help Request (issue #13) is not one of these kinds yet: it
 * opens one group SMS to every Circle Member, which this per-recipient
 * composer must not be mistaken for.
 */
export const SUPPORT_REQUEST_KINDS = ["call-me", "check-on-me", "bring-food", "bring-pads"] as const;
export type SupportRequestKind = (typeof SUPPORT_REQUEST_KINDS)[number];

export function isSupportRequestKind(kind: string): kind is SupportRequestKind {
  return (SUPPORT_REQUEST_KINDS as readonly string[]).includes(kind);
}

/** Someone a Support Request can go to: the parts of a Circle Member the composer needs. */
export interface SupportRequestRecipient {
  id: string;
  name: string;
  phone: NigerianMobile;
  channel: Channel;
  wording: Wording;
}

export interface ComposeSupportRequest {
  kind: SupportRequestKind;
  recipients: readonly SupportRequestRecipient[];
  /** Whether she can be reached by data right now. Offline forces SMS. */
  online: boolean;
  /** Her location, attached only when she chose to attach it (null or omitted to leave it out). */
  location?: Position | null;
  /** The "On it" link for an online request. Never included offline. */
  onItLink?: string | null;
}

export interface ComposedSupportRequest {
  recipientId: string;
  /** The message as it will arrive, before link encoding. */
  text: string;
  /** The `wa.me` or `sms:` link for Dispatch to open. */
  link: string;
}

/** A Google Maps search link to a place, as it goes into a message she sends (ADR-0008). */
export function mapLink(position: Position): string {
  return `https://www.google.com/maps/search/?api=1&query=${position.latitude},${position.longitude}`;
}

export function composeSupportRequestLinks(input: ComposeSupportRequest): ComposedSupportRequest[] {
  const kind: MessageKind = input.kind;
  return input.recipients.map((recipient) => {
    const lines = [messageText(kind, recipient)];
    if (input.location) lines.push(mapLink(input.location));
    if (input.online && input.onItLink) lines.push(input.onItLink);
    const text = lines.join("\n");
    const channel: Channel = input.online ? recipient.channel : "sms";
    return { recipientId: recipient.id, text, link: messageLink({ phone: recipient.phone, channel }, text) };
  });
}
