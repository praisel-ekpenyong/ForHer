---
status: proposed
---

# App Lock: a server-verified PIN, trusted sessions, and no offline unlock

App Lock is a 6-digit PIN that limits what ForHer shows on the phone and what the server returns. It is checked only on the server, as a bcrypt hash in a table the API cannot reach, so no PIN verifier ever lives on the phone. A PIN on a phone can be guessed offline in seconds, so we keep the verifier only where attempts can be counted. We chose this over a PIN checked on the phone, which would let her unlock offline, because a lock that anyone with the phone can brute-force protects nothing.

Trust belongs to a Supabase auth session (the `session_id` in her access token), not to a physical device. Once she has set a PIN, a session can read or write her history only after the PIN has been entered in that session. Setting her first PIN trusts only the session that set it, and changing her PIN takes trust away from every other session. Signing out ends the session, so signing in again on the same phone asks for the PIN again. The server enforces this through row-level security (`private.may_read_history()`), not just the UI.

The app re-locks after one minute in the background and every time it starts. Comfort Mode, 112, onboarding and the Acknowledgement page never need the PIN. Every other route is locked unless it is deliberately made public.

## Attempts and cooldowns

The server counts failed attempts per account, not per session, so starting a new session never resets the count. Attempts are serialized with a row lock, and a failure is always committed, so parallel requests cannot get past the limit.

| Consecutive failures | Wait before the next attempt |
| --- | --- |
| 1–4 | none |
| 5 | 1 minute |
| 6 | 5 minutes |
| 7 | 15 minutes |
| 8 | 1 hour |
| 9 | 4 hours |
| 10 or more | 24 hours |

An attempt made while a cooldown is running is refused without being checked or counted. The count goes back to zero when she enters the right PIN, when support resets her PIN, or when 24 hours pass with no failed attempt, so old mistakes never build up into permanent 24-hour lockouts. Even if someone keeps trying, that allows about ten guesses every 29 hours, so finding a 6-digit PIN would take about 170 years on average.

A forgotten PIN is reset by support after identity checks (issue #19). Reset removes her PIN, its attempt count, any cooldown and every trusted session. Support staff can call the reset, but they can never read PIN hashes.

## Offline

The phone remembers only whether a PIN is set, and only so it can show the lock screen offline. That flag never unlocks anything: if the status is missing, unknown or old, the app treats it as locked. Offline, the lock screen says she needs a connection to unlock, and Comfort Mode and 112 keep working. Protected history stays locked until she is online and the server has checked her PIN, so a User with a PIN cannot open her Logs while offline after the app re-locks. The same holds for a User without a PIN: until the server confirms that, the app stays locked.

Signing out does not expose what is left on the phone. Anything protected stays locked until someone signs in and the session is verified. Clearing it is never used instead of locking it.

## Consequences

- App Lock does not encrypt anything. Data on the phone (IndexedDB) and her sign-in session (localStorage) can be read by anyone who can open the browser's developer tools on that phone. Nothing ForHer publishes may say that App Lock encrypts her data or protects the phone itself (ADR-0005).
- Re-locking happens on the phone. The server goes on trusting a session until it ends, so anyone who takes a trusted session's tokens is trusted too.
- A 6-digit PIN is about 20 bits. If the database leaked, the hash would slow guessing only a little; the online attempt limit is what protects it.
- Because the count is per account, anyone who can sign in to her email can make her wait out cooldowns, for at most 24 hours at a time.
- Comfort Mode shows what she set up for it (helpful techniques, her saved clinic, and later Circle Member names and channels) without the PIN. That is by design (GLOSSARY, App Lock).
- App Lock needs an account, so it does not exist for someone who is signed out or in a build without a server (PR previews).
- The PIN is never written into an error, a log or the app's debugging output. Statement logging on the hosted database must not record function arguments.
- Every table holding her history adds `(select private.may_read_history())` to all of its row-level security policies, and sync skips those tables in a session that is not trusted. It keeps that session's outbox and never treats an empty answer as a reason to delete what is on the phone.
- Fingerprint unlock waits for Capacitor (ADR-0003).
