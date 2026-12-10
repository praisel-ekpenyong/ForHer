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
