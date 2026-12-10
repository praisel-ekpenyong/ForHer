// Reads the emails the local Supabase stack "sent", from its mail catcher
// (Mailpit, `local_smtp` in supabase/config.jsonc). Nothing leaves the machine.

const MAILPIT = "http://127.0.0.1:54324";

/**
 * How soon local Supabase sends one address another code: it refuses a
 * second request inside this window (`auth.email.max_frequency` in
 * supabase/config.jsonc).
 */
const ANOTHER_CODE_AFTER_MS = 1_000;

interface MailpitSummary {
  ID: string;
  Created: string;
}

interface MailpitMessage {
  Subject: string;
  Text: string;
}

export interface SignInEmail {
  subject: string;
  text: string;
  code: string;
}

/** A fresh address per test, so tests never read each other's codes. */
export function newEmail(label: string): string {
  return `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${MAILPIT}${path}`);
  if (!response.ok) throw new Error(`Mailpit ${path}: ${response.status}`);
  return (await response.json()) as T;
}

async function emailsTo(email: string): Promise<MailpitSummary[]> {
  const query = encodeURIComponent(`to:"${email}"`);
  return (await getJson<{ messages: MailpitSummary[] }>(`/api/v1/search?query=${query}`)).messages;
}

/**
 * Waits until local Supabase will send `email` another code. Asking sooner
 * after the last one is refused ("Too many tries"), so call this before any
 * request for a second code to the same address.
 */
export async function untilAnotherCodeCanBeSent(email: string): Promise<void> {
  const newest = (await emailsTo(email))[0];
  if (!newest) return;
  const wait = Date.parse(newest.Created) + ANOTHER_CODE_AFTER_MS + 100 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

/**
 * The newest sign-in email to `email`, waiting for it to arrive. Pass
 * `skip` (how many were already read) to wait for a newer one.
 */
export async function signInEmailTo(email: string, skip = 0): Promise<SignInEmail> {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const messages = await emailsTo(email);
    const newest = messages[0];
    if (newest && messages.length > skip) {
      const message = await getJson<MailpitMessage>(`/api/v1/message/${newest.ID}`);
      const code = /\b(\d{6})\b/.exec(message.Text)?.[1];
      if (!code) throw new Error(`No 6-digit code in the email to ${email}`);
      return { subject: message.Subject, text: message.Text, code };
    }
    if (Date.now() > deadline) throw new Error(`No sign-in email reached ${email}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
