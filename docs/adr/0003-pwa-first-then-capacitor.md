# PWA first, then Capacitor for Android and iOS

ForHer is a TypeScript/React web app. The pilot ships it as an installable PWA, and the same codebase is wrapped with Capacitor for the Play Store and App Store afterwards. We chose this over Flutter or native Kotlin to get one codebase, a pilot shared as a link with instant updates and no store review, a small footprint for low-end Android phones and costly data, and the stack that AI-assisted coding handles most reliably.

## Consequences

- The PWA cannot provide a home-screen widget, reliable fingerprint App Lock, a disguised icon or scheduled local notifications. These come in the Capacitor phase.
- Until then, Period Prep is pushed from the server, so the server must know the User's Period Window. The browser may evict data stored on the phone, so the cloud copy is the source of truth.
- Paid subscriptions inside the Play Store app will generally have to use Google Play Billing.
