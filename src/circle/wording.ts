import { i18n } from "../i18n/i18n.ts";

/**
 * The messages she sends a Circle Member from her own phone (ADR-0008): the
 * Circle Invite, and one per kind of Support Request (spec, story 52). Each
 * has discreet default wording in src/i18n/en.ts under `circle.messages`
 * that never mentions periods (story 53). She can change the wording of each
 * kind for each Circle Member (story 54).
 */
export const MESSAGE_KINDS = [
  "circle-invite",
  "call-me",
  "check-on-me",
  "bring-food",
  "bring-pads",
  "medical-help",
  "circle-heads-up",
] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/** Longest wording she can write for one message, in characters (the database agrees). */
export const WORDING_MAX = 500;

/** Her own wording for some message kinds, for one Circle Member. */
export type Wording = Partial<Record<MessageKind, string>>;

export function isMessageKind(kind: string): kind is MessageKind {
  return (MESSAGE_KINDS as readonly string[]).includes(kind);
}

/**
 * The usual wording of `kind`, addressed to a Circle Member called `name`.
 * With no name yet (null or blank, as in the form's placeholders before she
 * has typed one), the unnamed wording, so no placeholder greets nobody.
 */
export function defaultWording(kind: MessageKind, name: string | null): string {
  const trimmed = name?.trim() ?? "";
  return trimmed
    ? i18n.t(`circle.messages.${kind}`, { name: trimmed })
    : i18n.t(`circle.messagesWithoutName.${kind}`);
}

/** The text of a `kind` message to this Circle Member: her own wording, or the usual one. */
export function messageText(kind: MessageKind, member: { name: string; wording: Wording }): string {
  const own = member.wording[kind]?.trim();
  return own ? own : defaultWording(kind, member.name);
}
