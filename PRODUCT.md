# Product

<!-- impeccable:product-schema 1 -->

<!-- Written from docs/spec-v1.md, GLOSSARY.md and docs/adr/ on 2026-12-10. The product owner delegated every decision for the UI redesign ("make the decisions yourself"), so no interview was held; every fact below comes from those documents. -->

## Platform

web

## Users

Adult women (18+) in Nigeria, piloted with 50–200 women in Abuja over at least three cycles. She uses ForHer on an Android phone, often a low-cost one (Tecno, Infinix, itel, Samsung), sometimes shared with others, with expensive and unreliable mobile data. Two very different moments of use: setting things up when she is calm, and reaching for help when she is in pain.

Secondary audiences: Circle Members, who never install the app and only ever see the public "On it" page; pilot support staff, who use the admin screen.

## Product Purpose

ForHer connects cycle tracking to practical care, so she never has to work to get help on painful period days. Principle: **"Don't make her work for care": set up when calm, use when in pain.** Success in the pilot: at least 60% add a Circle Member, 40% send a Support Request, 70% of requests to smartphone members are acknowledged, 50% still logging in cycle 3.

## Positioning

Other period trackers record and predict. ForHer turns care into action: one tap writes a discreet Support Request and opens WhatsApp or SMS to someone she trusts, who never needs the app. Comfort Mode opens in one tap, asks nothing, works offline and bypasses the PIN.

## Operating Context

- Installed PWA, opened from the home-screen icon; Comfort Mode from the icon's long-press shortcut.
- Offline is normal. Everything in Comfort Mode is bundled and precached.
- Phones are shared and periods carry stigma: nothing on screen, in notifications or in messages may announce periods to someone glancing over her shoulder.
- Outbound actions are WhatsApp, SMS and phone calls opened from her own phone.

## Capabilities and Constraints

- Screens: Home, Comfort Mode, Comfort Mode setup, Period calendar and daily Log, Support Circle (list, add, change, welcome), Food and essentials, Period Prep, Your account (name, App Lock, Period Prep notifications, Quick Wipe, Doctor Report and export), sign-up and sign-in, unlock, ForHer Plus, the public "On it" page, support admin.
- English only, every string in `src/i18n/en.ts`, ready for translation. Glossary terms are binding (GLOSSARY.md).
- No analytics, ads or third-party trackers, ever (ADR-0005): no third-party font or asset CDNs at runtime.
- Wellness only: no diagnosis, no medication doses, no fertile window (ADR-0002, ADR-0007).
- Safety and privacy are never paywalled (ADR-0004).
- Stack: React 19, TanStack Router, Tailwind CSS v4, vite-plugin-pwa, Dexie. Playwright tests address the UI by role and accessible name.

## Brand Commitments

- Name: **ForHer**, written exactly so, never "FORHER".
- Voice: plain, warm, discreet, honest about uncertainty (a Period Window is always a range).
- Avoided words per GLOSSARY.md (no "SOS", "alert", "emergency mode", "Premium").

## Evidence on Hand

- Clinician-signed relief illustrations in `src/comfort/ReliefIllustration.tsx`.
- Bundled content: pain relief, Red Flags, meals, Abuja hospitals (`src/content/`). Some is placeholder until sign-off and must say so on screen.
- No photography, testimonials or press exist; none may be invented.

## Product Principles

1. Help is never more than one tap away, and never behind a lock, a question or a paywall.
2. Discreet by default: a glance at her screen, inbox or lock screen reveals nothing.
3. Honest about what ForHer knows: ranges, not dates; say "not sure" out loud.
4. Light on data and battery; works offline.
5. Calm when she is calm, direct when she is in pain.

## Accessibility & Inclusion

Large touch targets for use while in pain, readable on small low-end screens in bright light, honours reduced motion, WCAG AA contrast at minimum. Users may have limited literacy in English, so plain words over icons-only controls.
