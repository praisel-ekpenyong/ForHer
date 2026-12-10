import { whatsAppDigits, type NigerianMobile } from "./phone.ts";

export const CHANNELS = ["whatsapp", "sms"] as const;
/** How she reaches a Circle Member. */
export type Channel = (typeof CHANNELS)[number];

/**
 * The link that opens WhatsApp or the SMS app with `text` ready to send to
 * one Circle Member, for Dispatch to open. Formats from the device test
 * (docs/device-test-outbound-links.md).
 */
export function messageLink(to: { phone: NigerianMobile; channel: Channel }, text: string): string {
  const message = encodeURIComponent(text);
  return to.channel === "whatsapp"
    ? `https://wa.me/${whatsAppDigits(to.phone)}?text=${message}`
    : `sms:${to.phone}?body=${message}`;
}

/**
 * The link that opens the SMS app to several people at once with `text`
 * ready to send: the one group SMS of a Medical Help Request (ADR-0008).
 * Recipients are comma-separated, the form the device test confirmed on
 * Tecno, Infinix, itel and Samsung phones (docs/device-test-outbound-links.md).
 *
 * Issue #13's fallback was conditional: only if group `sms:` links failed
 * the device test (#2) would Medical Help open one SMS after another. They
 * did not fail — the maintainer's result on #2 (10 Dec 2026) was that every
 * row worked on all four families, and the confirmed recommendation was
 * this one comma-separated group link — so no one-by-one fallback exists
 * here. (The offline and WhatsApp-not-installed rows were not recorded;
 * see the findings doc. If a real phone ever disagrees, that report wins.)
 */
export function groupSmsLink(phones: readonly NigerianMobile[], text: string): string {
  return `sms:${phones.join(",")}?body=${encodeURIComponent(text)}`;
}
