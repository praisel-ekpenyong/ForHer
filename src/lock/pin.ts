/** App Lock PIN length (ADR-0009). The server checks the same rule. */
export const PIN_LENGTH = 6;

const PIN = /^[0-9]{6}$/;

/** Whether `typed` is a PIN: exactly six ASCII digits, nothing else. */
export function isPin(typed: string): boolean {
  return PIN.test(typed);
}
