import type { Channel } from "../circle/links.ts";
import { groupSmsLink, messageLink } from "../circle/links.ts";
import type { NigerianMobile } from "../circle/phone.ts";
import { defaultWording, messageText, type MessageKind, type Wording } from "../circle/wording.ts";
import type { Position } from "../location/location.ts";

/**
 * The Support Request composer (spec, module 3; ADR-0008; issue #11). Pure:
 * it takes a kind, the recipients, her wording preferences, an optional
 * location and whether she is online, and returns the outbound links (with
 * the message in each) for Dispatch to open. One link per recipient, each by
 * that Circle Member's own channel — except offline, when everything goes by
 * SMS on her airtime and no message carries an "On it" link.
 *
 * The Medical Help Request (issue #13) is not one of these everyday kinds:
 * it opens one group SMS to every Circle Member (below), whatever each
 * member's own channel, and is recorded under its own kind. It is the most
 * serious kind of Support Request (GLOSSARY): it goes to everyone at once
 * and carries her location unless she turns that off.
 */
export const SUPPORT_REQUEST_KINDS = ["call-me", "check-on-me", "bring-food", "bring-pads"] as const;
export type SupportRequestKind = (typeof SUPPORT_REQUEST_KINDS)[number];

export function isSupportRequestKind(kind: string): kind is SupportRequestKind {
  return (SUPPORT_REQUEST_KINDS as readonly string[]).includes(kind);
}

/** The Medical Help Request kind (issue #13): recorded like the everyday kinds, but never one she chooses per Circle Member. */
export const MEDICAL_HELP_KIND = "medical-help" as const;
export type MedicalHelpKind = typeof MEDICAL_HELP_KIND;

/** Every kind a stored Support Request record can carry: the everyday kinds, plus a Medical Help Request. */
export type RecordedSupportRequestKind = SupportRequestKind | MedicalHelpKind;

export function isRecordedSupportRequestKind(kind: string): kind is RecordedSupportRequestKind {
  return isSupportRequestKind(kind) || kind === MEDICAL_HELP_KIND;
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

export interface ComposeMedicalHelpRequest {
  /** Every Circle Member: a Medical Help Request goes to all of them at once. */
  recipients: readonly SupportRequestRecipient[];
  /** Her location, attached by default; null or omitted when she turned it off (or none is known). */
  location?: Position | null;
  /** The "On it" link for an online request. Never included offline. */
  onItLink?: string | null;
}

export interface ComposedMedicalHelpRequest {
  recipientIds: string[];
  /** The one message as it will arrive, before link encoding. */
  text: string;
  /** The single group `sms:` link for Dispatch to open. */
  link: string;
}

/**
 * A Medical Help Request: ONE group SMS to every Circle Member, so she taps
 * Send once and everyone knows (ADR-0008). SMS always — it uses her airtime
 * and works without data — so each member's own channel plays no part here.
 *
 * One message cannot carry a different wording per person, so the group
 * takes the usual medical-help wording, not any one member's own (issue
 * #48, still open). The lines after it are the same ones an everyday
 * request carries: her map link when her location is attached, then the
 * "On it" link when she is online. Null when there is no one to send to.
 */
export function composeMedicalHelpRequest(input: ComposeMedicalHelpRequest): ComposedMedicalHelpRequest | null {
  if (input.recipients.length === 0) return null;
  const lines = [defaultWording(MEDICAL_HELP_KIND, null)];
  if (input.location) lines.push(mapLink(input.location));
  if (input.onItLink) lines.push(input.onItLink);
  const text = lines.join("\n");
  return {
    recipientIds: input.recipients.map((recipient) => recipient.id),
    text,
    link: groupSmsLink(
      input.recipients.map((recipient) => recipient.phone),
      text,
    ),
  };
}
