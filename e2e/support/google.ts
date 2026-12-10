import type { Page } from "@playwright/test";
import type { TestAccount } from "./accounts.ts";

// Stands in for Google (issue #4). The local stack has no Google, so when the
// app sends her to Supabase's Google sign-in, the browser is answered here
// instead, the way Supabase answers once Google says yes: back to the app's
// return address with her session in it. The account is a real one in local
// Supabase, so everything after Google is the real thing.

export interface GoogleVisit {
  /** The provider the app asked Supabase for. */
  provider: string | null;
  /** Where the app asked to be sent back to. */
  redirectTo: string | null;
}

function answerWith(redirectTo: string, fragment: URLSearchParams): string {
  const target = JSON.stringify(`${redirectTo}#${fragment.toString()}`);
  return `<!doctype html><script>location.replace(${target})</script>`;
}

/** Google signs her in to `account`. Returns what the app asked for, once it has. */
export async function googleSignsIn(page: Page, account: TestAccount): Promise<GoogleVisit> {
  const { data } = await account.client.auth.getSession();
  const session = data.session;
  if (!session) throw new Error("The test account isn't signed in");
  return standIn(page, new URLSearchParams({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: String(session.expires_in),
    expires_at: String(session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in),
    token_type: "bearer",
    provider_token: "stand-in-google-token",
  }));
}

/** She closes Google's screen without signing in. */
export async function googleIsCancelled(page: Page): Promise<GoogleVisit> {
  return standIn(page, new URLSearchParams({
    error: "access_denied",
    error_code: "access_denied",
    error_description: "The user cancelled",
  }));
}

/** She leaves Google's screen open and never comes back to the app from it. */
export async function googleIsLeft(page: Page): Promise<void> {
  await page.route("**/auth/v1/authorize?**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Google</h1>" }), { times: 1 });
}

async function standIn(page: Page, fragment: URLSearchParams): Promise<GoogleVisit> {
  const visit: GoogleVisit = { provider: null, redirectTo: null };
  await page.route("**/auth/v1/authorize?**", async (route) => {
    const asked = new URL(route.request().url());
    visit.provider = asked.searchParams.get("provider");
    visit.redirectTo = asked.searchParams.get("redirect_to");
    await route.fulfill({
      contentType: "text/html",
      body: answerWith(visit.redirectTo ?? "about:blank", fragment),
    });
  }, { times: 1 });
  return visit;
}
