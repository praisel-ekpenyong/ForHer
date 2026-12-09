# Circle Members do not need the ForHer app

Circle Members get Support Requests as ordinary WhatsApp or SMS messages and never have to install ForHer. Partner-sharing features in other apps (Flo for Partners, Clue Connect) require the other person to install the app. Partners and relatives rarely install a period app, and about 40% of Nigerian women use basic feature phones (GSMA, 2025), so a design that needs the app would leave most Support Circles empty. Do not "upgrade" this to app-to-app push notifications.

## Consequences

- Each Circle Member has one channel, WhatsApp or SMS. In v1 the User sends every message from her own phone (see ADR-0008).
- Acknowledgement works through an "On it" link in the message. A Circle Member on a feature phone cannot acknowledge, and the User sees the request as "Sent".
- Once ForHer sends messages itself (through the WhatsApp Cloud API), a person must accept a Circle Invite before ForHer messages them. Until then, a Circle Member joins as soon as the User adds them, because the messages come from her and not from ForHer.
