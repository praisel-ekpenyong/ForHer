/**
 * A Nigerian mobile number in international form (`+234` and ten digits), as
 * stored for a Circle Member and put into `wa.me` and `sms:` links. Circle
 * Members are reached by WhatsApp or SMS, so only mobile numbers (070, 080,
 * 081, 090 and 091) are accepted, not the toll-free 0800 or premium-rate
 * 0700 numbers. The database checks the same (…_circle_members.sql).
 */
export type NigerianMobile = `+234${string}`;

const MOBILE = /^(?![78]00)[789][01]\d{8}$/;

/** The mobile number she typed, in international form, or null if it isn't one. */
export function nigerianMobile(typed: string): NigerianMobile | null {
  let digits = typed.replace(/[\s().-]/g, "");
  if (digits.startsWith("+234")) digits = digits.slice(4);
  else if (digits.startsWith("234")) digits = digits.slice(3);
  // "+234 (0) 803…" and "0803…" both carry the trunk 0.
  if (digits.startsWith("0")) digits = digits.slice(1);
  return MOBILE.test(digits) ? `+234${digits}` : null;
}

/** As she would write it: "0803 123 4567". */
export function localFormat(number: NigerianMobile): string {
  const national = `0${number.slice(4)}`;
  return `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`;
}

/** Digits only, as `wa.me` wants them: "2348031234567". */
export function whatsAppDigits(number: NigerianMobile): string {
  return number.slice(1);
}
