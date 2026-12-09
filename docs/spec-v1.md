# FORHER v1 spec

Tickets: GitHub issues #1–#20.

## Problem Statement

Many women in Nigeria regularly go through painful, draining period days. Getting help on those days is harder than it should be. When a woman is in pain she doesn't want to answer questions, search for remedies, chat with a bot or work out whom to call. She just needs help.

Existing period trackers (Flo, Clue and others) mostly record cycles and predict dates. Their partner-sharing features make the other person install the app, often cost money, and turn shared data into information but not into actual help. These apps also don't fit Nigeria well:
- Phones are often shared, and periods carry stigma.
- Data is expensive.
- Many of the people a woman would lean on own only a feature phone.
- She will be wary of apps that leak health data, as Flo did through advertising and analytics SDKs.

## Solution

FORHER v1 is an installable web app (PWA) for adult women (18+), piloted with 50–200 women in Abuja over at least three cycles. Its principle is **"Don't make her work for care": set up when calm, use when in pain.**

- **Cycle Tracking:** she keeps a Log of flow, pain, symptoms, mood, whether she took pain relief, and notes. FORHER predicts an honest Period Window (a range, never a single day) and says plainly when she has an Irregular Cycle.
- **Comfort Mode:** one tap from the home-screen icon, zero questions, and it works offline and without unlocking App Lock. It shows non-drug pain relief, a hydration nudge, her Support Requests, 112, and the nearest Abuja emergency hospitals.
- **Support Circle:** she adds trusted people (Circle Members) who never need the app.
  - One tap writes a discreetly worded Support Request, such as call me, check on me, bring food or bring pads, and opens WhatsApp or SMS with it ready. She sends it from her own phone.
  - Smartphone members tap an "On it" link, and she sees the Acknowledgement.
  - A Medical Help Request opens one group SMS to everyone, with her location.
- **Period Prep:** shortly before her Period Window, a discreet notification says her Comfort Mode is ready. It includes restock reminders, meals she likes, and a prompt to send a Circle Heads-up.
- **Personal Health:** a basic Doctor Report she can share, raw data export, and a Quick Wipe that deletes everything.
- **Privacy by default:** a PIN App Lock, discreet notifications, no advertising or analytics SDKs, and no collection of sexual-health data.
- **Wellness only:** no diagnosis and no medication doses. A clinician reviews the content.

Records:
- [GLOSSARY.md](../GLOSSARY.md)
- [ADR-0001 to ADR-0008](./adr/)

## User Stories

### Onboarding and account

1. As a User, I want to sign up with a one-time code sent to my email, so that I don't need a password and FORHER needs no paid SMS.
2. As a User, I want to sign up with Google instead, so that I can join in one tap.
3. As a User, I want the email subject and body to be discreet (no mention of periods), so that someone glancing at my inbox learns nothing.
4. As a User, I want to give my date of birth at signup, so that FORHER can confirm I'm 18 or older.
5. As a person under 18, I want a kind, clear message that FORHER is for adults, so that I'm not left confused.
6. As a User, I want to read plain-language consent for how my health data is used and give it explicitly, so that I know what I'm agreeing to.
7. As a User, I want to enter when my last period started and how long my cycle usually is, or say "not sure", so that predictions can start right away.
8. As a User, I want an optional step to add one person I'd call on a bad day, so that my Support Circle has someone in it from the start.
9. As a User, I want to finish onboarding in under two minutes, so that setting up doesn't feel like work.
10. As a User, I want to choose a display name that appears in my messages, so that my Circle Members recognise me even if I use a nickname.
11. As a User, I want to install FORHER to my home screen from a link, so that I can use it like an app without the Play Store.

### Logs and Cycle Tracking

12. As a User, I want to log period days with a flow level (light, medium, heavy, very heavy), so that FORHER knows when my periods happen.
13. As a User, I want to log pain from 0 to 10 and where it hurts, so that I can see how bad my pain usually is.
14. As a User, I want to pick symptoms from a preset list, so that logging is quick.
15. As a User, I want to create my own custom symptoms, so that I can track things the preset list misses.
16. As a User, I want to log my mood, so that I can notice emotional patterns across my cycle.
17. As a User, I want to record whether I took pain relief, without being asked which drug or dose, so that my history is complete without FORHER giving medication advice.
18. As a User, I want to add free-text notes to a day, so that I can remember the details.
19. As a User, I want to log days in the past and edit or delete earlier Logs, so that my history stays accurate.
20. As a User, I want logging to work fully offline and sync later, so that no data or signal doesn't stop me.
21. As a User, I want to see my next Period Window as a range of days, so that I'm never misled by a falsely exact date.
22. As a User with fewer than three logged cycles, I want a wide Period Window based on what I told FORHER at signup, so that predictions are useful from day one and honest about their uncertainty.
23. As a User with several logged cycles, I want the Period Window to be based on my recent cycles and to widen when they vary, so that it reflects my real body.
24. As a User whose cycles vary a lot, I want FORHER to tell me plainly that I have an Irregular Cycle and stop sending confident predictions, so that I'm not repeatedly told the wrong thing.
25. As a User whose cycles are often shorter than 24 or longer than 38 days, I want a gentle note that this is worth mentioning to a doctor, so that I can raise it without being alarmed.
26. As a User, I want a calendar view of past periods and Logs, so that I can see my history at a glance.
27. As a User, I want to see my past cycles' lengths, so that I understand my own rhythm.
28. As a User, I want FORHER never to ask about sexual activity, pregnancy tests or contraception, so that the app never holds data that could be used against me.
29. As a User, I want FORHER to never show a fertile window, so that I'm not tempted to rely on it as birth control.

### Red Flags and medical help

30. As a User who logs a Red Flag (for example fainting, very heavy bleeding, pain unlike my usual pain, or possible pregnancy), I want FORHER to stop suggesting self-care and point me to medical help, so that I don't treat something dangerous at home.
31. As a User, I want Comfort Mode to show a short "get medical help if…" list, so that I recognise Red Flags without answering questions.
32. As a User, I want to call 112 in one tap from Comfort Mode, so that emergency help is never more than one tap away.
33. As a User in Abuja, I want to see the nearest hospitals with 24-hour emergency care and call them in one tap, so that I know where to go even if I never saved a clinic.
34. As a User, I want to save my own preferred clinic, so that it is shown first.
35. As a User, I want all health guidance to be general wellness advice reviewed by a clinician, with medication mentioned only neutrally ("follow the pack instructions"), so that I can trust it.

### Comfort Mode

36. As a User in pain, I want to open Comfort Mode in one tap by long-pressing the FORHER icon, so that help is there before I've even opened the app.
37. As a User in pain, I want Comfort Mode to ask me nothing, so that I'm not made to work for care.
38. As a User in pain, I want Comfort Mode to open without my App Lock PIN, so that being in pain is never blocked by a lock screen.
39. As a User, I want Comfort Mode to show nothing from my history, so that skipping the PIN never exposes my private data.
40. As a User in pain, I want short, illustrated pain-relief guidance that doesn't start with drugs (heat, positions, breathing, gentle movement, food), so that I can feel better whatever I think about medication.
41. As a User, I want a simple breathing guide I can follow, so that I can calm my body through cramps.
42. As a User, I want a hydration nudge, so that I remember to drink water.
43. As a User, I want Comfort Mode to work fully offline, so that it helps even when I have no data.
44. As a User, I want Comfort Mode to work before I've set anything up, using sensible defaults (pain relief, 112, hospitals, "add someone"), so that it is useful from my first day.
45. As a User, I want the techniques I mark as helpful to appear first next time, so that Comfort Mode learns what works for me.
46. As a User, I want the Support Requests I use most to appear first, so that the help I usually need is quickest to reach.

### Support Circle

47. As a User, I want to add a Circle Member with a name, phone number and channel (WhatsApp or SMS), so that FORHER knows how to reach them.
48. As a User, I want to pick a Circle Member from my phone's contacts if my phone supports it, so that I don't have to type numbers.
49. As a User, I want to send an optional Circle Invite from my own phone saying I may call on them when I'm not feeling well, so that the person isn't surprised later.
50. As a User, I want to edit or remove a Circle Member at any time, and removal to be silent, so that I can take someone out of my circle safely.
51. As a User, I want up to three Circle Members free, so that basic support never costs money.
52. As a User, I want to choose which Support Requests appear for me, from call me, check on me, bring food, bring pads and get me medical help, so that Comfort Mode shows the help I actually use.
53. As a User, I want every message to be worded discreetly by default and never mention periods, so that I'm never exposed to stigma.
54. As a User, I want to change the wording for each Circle Member, so that the message to my mum can differ from the one to my partner.
55. As a User, I want Circle Members to see only what I send them, never my Logs or cycle, so that being in my circle doesn't mean being in my health data.

### Support Requests and Acknowledgement

56. As a User in pain, I want to tap a Support Request and a Circle Member and have WhatsApp or SMS open with the message ready, so that sending it is a single Send tap.
57. As a User, I want to attach my location to a Support Request if I choose to, so that the person bringing food can find me.
58. As a User, I want messages to include an "On it" link when I'm online, so that a Circle Member with a smartphone can confirm they're coming.
59. As a Circle Member with a smartphone, I want to tap the link and see a simple page with the request and an "On it" button, so that I can let her know I'm coming without installing anything.
60. As a Circle Member, I want that page to show nothing from her health history, so that her privacy is respected.
61. As a Circle Member, I want the link to stop working after 24 hours, so that old requests can't be confused with new ones.
62. As a User, I want to see whether each recent request is "Sent" or "On it" (and by whom), so that I know if help is coming.
63. As a User, I want an honest note on "Sent" that some people can't confirm from their phone, so that silence doesn't frighten me unnecessarily.
64. As a User whose request has gone unacknowledged, I want one tap to send it to someone else, so that I stay in control without automatic escalation.
65. As a User with no mobile data, I want Support Requests to open SMS instead, so that they still go out using my airtime.
66. As a User, I want requests I send offline to show up in my history once I'm back online, so that my record is complete.

### Medical Help Request

67. As a User needing medical help, I want one tap to open a single group SMS to every Circle Member, with my location and the message already filled in, so that everyone knows in one Send.
68. As a User, I want my location attached to a Medical Help Request by default, with the option to turn it off, so that people can find me fast without me thinking about it.
69. As a User, I want FORHER to ask for location permission while I'm setting up Comfort Mode, not during a crisis, so that no permission prompt gets in my way when I'm in pain.
70. As a User, after sending a Medical Help Request, I want an option to share my live location on WhatsApp with one Circle Member, so that they can follow me to the hospital.
71. As a User, I want 112 and the nearest hospitals shown right after a Medical Help Request, so that I can get professional help as well.

### Period Prep and Circle Heads-up

72. As a User, I want a discreet notification about two days before my Period Window opens, saying my Comfort Mode is ready, so that I feel prepared rather than ambushed.
73. As a User, I want Period Prep to remind me to restock the essentials I told FORHER I use, so that I'm not caught without pads.
74. As a User, I want Period Prep to suggest two or three Nigerian meals I've marked as liked, so that I eat well on hard days.
75. As a User, I want Period Prep to offer to send a Circle Heads-up to the Circle Members I've chosen, ready to send in WhatsApp, so that the people close to me can check in.
76. As a User, I want to choose for each Circle Member whether they get Circle Heads-ups, so that I can keep someone in my circle without them knowing my cycle timing.
77. As a User with an Irregular Cycle, I want Period Prep to stop pretending to know my dates, so that I'm not misled.
78. As a User, I want notifications never to mention periods, so that anyone who sees my lock screen learns nothing.
79. As a User, I want to turn Period Prep off, so that I control my notifications.

### Food and essentials

80. As a User, I want to browse a short, nutritionist-reviewed list of Nigerian meals that may help on period days, so that I get practical food ideas that fit my life.
81. As a User, I want to mark meals as liked, so that Period Prep and Comfort Mode suggest what I actually enjoy.
82. As a User, I want to list the essentials I use (pads, tampons, cups, pain relief), so that restock reminders match me.

### Privacy and security

83. As a User on a shared phone, I want to set a PIN App Lock that protects my history and Logs, so that others using my phone can't see my data.
84. As a User, I want signing in on a new device to need my sign-in code and my PIN, so that someone with access to my email or Google account still can't read my history.
85. As a User, I want PIN attempts to be limited, so that my PIN can't be guessed.
86. As a User who forgot my PIN, I want to recover it through FORHER support after identity checks, so that I'm not locked out of my own history.
87. As a User, I want Quick Wipe to delete all my data from this phone immediately, even offline, and from the server as soon as I'm online, so that I can erase FORHER completely when I need to.
88. As a User, I want to be told honestly that backups are cleared within 7 days and that messages I already sent can't be unsent, so that I know exactly what Quick Wipe does.
89. As a User, I want to export all my raw data, so that I can exercise my right to data portability.
90. As a User, I want FORHER to contain no advertising or analytics trackers, so that my health data never reaches advertisers.
91. As a User, I want the privacy notice to describe protections exactly as they are, without overclaiming encryption, so that I can trust what FORHER tells me.

### Personal Health and the Doctor Report

92. As a User, I want to generate a basic Doctor Report summarising my recent cycles, periods, pain and symptoms, so that I can show a doctor clear information.
93. As a User, I want to share the Doctor Report as a PDF over WhatsApp, or save it, even offline, so that I can bring it to any appointment.
94. As a User, I want to choose the date range in the report, so that I share only what's relevant.

### FORHER Plus (pilot)

95. As a pilot User, I want every Plus feature unlocked during the pilot, so that I can try the full experience.
96. As a pilot User, I want to see what FORHER Plus would include and its price, and tap "I'd pay for this", so that I can tell the team whether it's worth paying for.
97. As a User, I want safety, privacy and my legal rights never put behind a paywall, so that money never stands between me and help.

### Support staff (admin)

98. As a support staff member, I want to find an account by email, so that I can help a User who contacts support on WhatsApp.
99. As a support staff member, I want to reset a User's App Lock PIN after identity checks, so that she can regain access.
100. As a support staff member, I want to remove a Circle Member's phone number when that person asks, so that people can stop being listed in someone's circle.
101. As a support staff member, I want to be unable to see any User's Logs, so that supporting someone never means reading her health data.
102. As a FORHER founder, I want every staff action recorded in an audit log, so that misuse is visible.

### Pilot learning

103. As a FORHER founder, I want first-party usage events that never contain health details, so that I can measure the pilot without exposing Users' health data.
104. As a FORHER founder, I want to see how many Users add at least one Circle Member, send at least one Support Request, get Acknowledgements, and keep logging into cycle 3, so that I can judge whether FORHER's main idea works.
105. As a FORHER founder, I want to record taps on the Plus interest button, so that I can gauge whether people would pay.

## Implementation Decisions

**Platform and stack** (ADR-0003):
- A static single-page PWA: React 19 with the React Compiler, Vite, strict TypeScript, TanStack Router, Tailwind CSS v4, vite-plugin-pwa (Workbox with a custom service worker for Web Push), Dexie (IndexedDB), Zod and i18next.
- English only, with every string ready for translation.
- Capacitor wraps the same codebase after the pilot. Nothing in v1 may rely on server-side rendering.

**Backend** (ADR-0006, *proposed* pending lawyer review):
- Supabase in eu-west-2 (London): Postgres with row-level security on every User-owned table, Supabase Auth, Edge Functions and scheduled jobs.
- No advertising, analytics or attribution SDKs, ever (ADR-0005).

**Authentication:**
- Supabase Auth with an email one-time code (discreet email template, sent through a custom SMTP provider on a free tier) and Google sign-in.
- Signup checks date of birth and refuses under-18s. Only the year of birth is stored, along with an "adult confirmed" flag.
- Consent is a versioned record: version and timestamp.
- **New device:** if the User has set an App Lock PIN, a session on a device FORHER hasn't seen before stays limited until she enters the PIN. The PIN is checked on the server, stored as a slow hash, and limited to a few attempts before lockout.

**Modules:**

1. **Cycle rules (deep module, pure TypeScript, no I/O).**
   - Input: her logged period days, her stated typical cycle length, and "today".
   - Output: past cycles, the current Period Window, an Irregular Cycle flag, a "worth mentioning to a doctor" flag (cycles outside 24–38 days), and the Period Prep date.
   - Rules:
     - Fewer than three cycles: stated length ±4 days.
     - Otherwise: the average of the last six cycles, with the window widening as they vary.
     - Irregular Cycle: shortest and longest recent cycles differ by more than 9 days.
     - A new period starts with the first flow day after a run of days without flow; the length of that run is a named constant (proposed 10).
     - The clinician confirms every threshold, and each is a named constant.
   - The same module runs in the app and in the Period Prep job, so they always agree.

2. **Local store and sync** (ADR-0005).
   - Dexie holds Logs, Circle Members, preferences and recent Support Requests on the phone. The app reads and writes locally first.
   - Each change is written to an outbox. Sync pushes the outbox to Supabase, then pulls anything changed since the last sync cursor. Records have client-generated IDs and updated-at timestamps, and the most recent edit wins.
   - The app asks the browser to keep its storage. The server copy is the source of truth for restoring.

3. **Support Request composer** (ADR-0008).
   - Input: request kind, recipients, her wording preferences, optional location, and whether she's online.
   - Online: it registers the Support Request on the server, which returns an unguessable token for the "On it" link (expires after 24 hours), then composes the message.
   - Offline: it composes the message without a link, forces SMS, and queues the request record for sync.
   - It returns a list of outbound links: `wa.me` with the text filled in, `sms:` with recipient(s) and body, or `tel:`.
   - A Medical Help Request produces one group `sms:` link to every Circle Member, with a Google Maps link to her location. If group or pre-filled `sms:` links prove unreliable on a device, it falls back to copying the message and opening one recipient at a time.
   - Default wording per request kind never mentions periods. She can override the wording for each Circle Member.

4. **Dispatch.** The single place where outbound links (`wa.me`, `sms:`, `tel:`, map links) are opened. Nothing else in the app opens them.

5. **Acknowledgement page.**
   - A public, token-based route.
   - It shows the User's display name, the discreet request text, and an "On it" button. Tapping it records an Acknowledgement against the Support Request.
   - It shows nothing else about her. Expired or unknown tokens show a neutral message.
   - Her app shows status ("Sent", or "On it" with who) and refreshes when opened or focused.

6. **Comfort Mode.**
   - A route opened by a manifest shortcut. It opens without App Lock and reads only Comfort Mode data: Support Request buttons, Circle Member names and channels, liked techniques, her saved clinic.
   - All its content (pain-relief cards, breathing guide, Red Flag list, hydration nudge, Abuja hospital list with coordinates) is bundled and precached.
   - Hospitals are sorted by distance when location permission was granted during setup.
   - Ordering learned from what she marks helpful and what she uses lives in local preferences.

7. **App Lock.**
   - Protects every route except Comfort Mode, onboarding and the Acknowledgement page.
   - Locks when the app goes to the background after a short timeout.
   - PIN only in the PWA. Fingerprint unlock comes with Capacitor.

8. **Period Prep job.**
   - A daily scheduled Edge Function that takes "now" as a parameter.
   - For each User with Period Prep on and a non-Irregular Cycle, it uses the cycle rules module on her synced Logs. When today is the Period Prep date (about two days before the window opens), it sends a high-priority Web Push with discreet text.
   - The notification opens a Period Prep screen: Comfort Mode ready, restock reminder, liked meals, and a Circle Heads-up prompt for opted-in Circle Members that opens WhatsApp with the message filled in.

9. **Content.**
   - Pain-relief guidance, Red Flags, meals and the Abuja hospital list are versioned static content bundled with the app.
   - Each item records that the clinician (or, for meals, the nutritionist) has signed it off, and only signed-off content ships (ADR-0002).

10. **Doctor Report and export.**
    - The Doctor Report PDF is generated on the phone from local data for a chosen date range, so it works offline. It's shared through the Web Share API.
    - Raw export is a JSON file of all her data.

11. **Quick Wipe.**
    - On the phone: clears Dexie and caches, unsubscribes push, and signs out immediately.
    - It records a pending server deletion that runs as soon as she's online, deleting her Logs, Circle Members, Support Requests, Acknowledgements, push subscriptions, events and her auth user.
    - The privacy notice says backups are cleared within 7 days.

12. **Admin.**
    - A separate, staff-only app or route using a dedicated staff role.
    - Staff can look up an account by email, reset a PIN, and remove a Circle Member.
    - Database permissions, not just the UI, stop staff reading Logs.
    - Every staff action writes an audit record.

13. **Pilot events.**
    - A first-party event table with a pseudonymous User ID, event name and timestamp only. No health details.
    - Events: onboarding completed, Circle Member added, Circle Invite sent, Support Request sent (kind only), Acknowledgement received, Comfort Mode opened, Period Prep opened, Plus interest tapped, Doctor Report generated, Quick Wipe.

14. **FORHER Plus (pilot).** All features are unlocked. A Plus screen shows the planned contents and price, with an interest button that logs an event. No billing.

**Data model (Postgres; every User-owned table is protected by row-level security on the owner):**
- **Profile:** display name, year of birth, adult flag, consent version, typical cycle length, Period Prep setting, saved clinic, and a PIN hash with attempt counter.
- **Log:** one per User per day, with flow, pain score and location, symptoms, mood, a pain-relief flag and notes.
- **Custom symptom.**
- **Circle Member:** name, phone, channel, custom wording, Circle Heads-up opt-in.
- **Support Request:** kind, recipient members, location attached or not, created-offline flag, token hash, expiry.
- **Acknowledgement:** request and member.
- **Push subscription.**
- **Preferences:** liked techniques, liked meals, essentials.
- **Event.**
- **Staff audit record.**
- **Pending deletion.**

There are no fields for sexual activity, pregnancy tests, contraception or fertility (ADR-0007).

**Comfort Mode and App Lock** (ADR-0004): every free and safety-related feature listed in ADR-0004 must keep working with no subscription state.

## Testing Decisions

- **What a good test is:** it checks what she sees and what leaves the app (outbound links, notifications, stored server state where that is what the user can see). It does not check component internals, hook calls or private functions. Tests should survive a rewrite of the internals.
- **Seam 1, the app as she uses it (the main seam):**
  - Playwright drives the built PWA in a mobile Chrome viewport against a local Supabase stack.
  - It covers onboarding, logging, Comfort Mode (including bypassing App Lock and working offline), Circle Member management, Support Requests end to end (compose, then the Acknowledgement page in a second browser context acting as the Circle Member, then status in her app), the Medical Help Request, App Lock and new-device PIN, Quick Wipe, Doctor Report generation, and offline behaviour with sync, using Playwright's offline mode.
  - Most user stories are tested here.
- **Seam 2, the outbound and time boundary:**
  - In tests, Dispatch is replaced with a recorder, so tests check exactly which `wa.me`, `sms:` and `tel:` links were opened, with which recipients and text. No real messages are sent.
  - A controllable clock is injected into the app and the Period Prep job, so Period Prep and link expiry can be tested without waiting real days.
  - Web Push sending is replaced by a recorder in the Period Prep job's tests.
- **Seam 3, cycle rules (deep module):**
  - Table-driven Vitest tests on the pure cycle rules module: the first cycle, fewer than three cycles, exactly the Irregular threshold, cycles outside 24–38 days, gaps in Logs, spotting runs, and a single very long cycle.
  - Browser tests only check that its output is wired into the UI.
- **Manual device test (before Support Circle work starts):**
  - Check that an installed PWA can open `sms:` links with the body filled in and several recipients, `wa.me` links, and `tel:` links, on Tecno, Infinix, itel and Samsung phones with their default SMS apps.
  - The results decide whether the composer's clipboard fallback is the main path on any device family.
- **Security checks:** automated tests that row-level security stops one User reading another's rows, and stops the staff role reading Logs.
- **Prior art:** none. This is a new repository, so these tests set the pattern.

## Out of Scope

- AI features of any kind, including an AI chat companion.
- FORHER sending messages itself (WhatsApp Cloud API or SMS provider). Planned next, per ADR-0008, along with phone-number sign-in and required Circle Invite acceptance.
- Capacitor or native builds and everything that depends on them: the home-screen widget, fingerprint App Lock, disguised or neutral icon, scheduled local notifications, and continuous live location from FORHER itself.
- Play Store and App Store distribution, and Google Play Billing.
- Real billing or payments (Paystack and so on).
- Ordering food or essentials through partners.
- Fertile window, ovulation prediction, and any sexual-health data (ADR-0007).
- End-to-end encryption of health data. Revisit before public launch.
- Peer community.
- Languages other than English, and Pidgin message templates.
- Wearable integrations.
- Hospital and clinic data outside Abuja.

## Further Notes

**Start these in week 1; they take longer than the code:**
- A Nigerian data-protection lawyer to review cross-border hosting in London (ADR-0006) and the storage of Circle Members' phone numbers.
- A licensed Nigerian clinician to review pain-relief content, Red Flags, cycle thresholds and the Abuja hospital list.
- A nutritionist to review the meals.
- A WhatsApp support number staffed during the pilot.
- A custom SMTP provider for the sign-in emails.
- A Google OAuth client for Google sign-in.

**Pilot success targets:**
- ≥60% of Users add at least one Circle Member.
- ≥40% send at least one Support Request.
- ≥70% of requests to smartphone members are acknowledged.
- ≥50% are still logging in cycle 3.
- Plus interest is measured.

**Biggest risk:** behaviour of `sms:` and `wa.me` links from an installed PWA on popular Nigerian Android phones. The device test above must happen first.

All copy, notifications and messages must stay discreet (no period wording) and follow the glossary vocabulary.
