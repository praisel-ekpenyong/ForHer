# In v1, Support Requests are sent from her own phone

In v1, ForHer sends no messages. When the User taps a Support Request, ForHer writes the message (discreetly worded, with an "On it" link and her location if she attached it) and opens WhatsApp or her SMS app with it filled in. She sends it from her own number. A Medical Help Request opens one group SMS to every Circle Member, because SMS works without data and a single Send is fast enough in a crisis. When she is offline, everything goes by SMS and the message carries no link.

We chose this over sending through Termii or the WhatsApp Cloud API so the pilot needs no paid messaging, no sender-ID registration, no DND-route setup and no Meta business verification. The costs are that she needs one extra tap, there is no automatic simultaneous delivery, and Circle Heads-up has to be a prompt rather than an automatic message. Sending through the WhatsApp Cloud API, directly from Meta, is the planned next step. When it arrives, Circle Invites must be accepted again (ADR-0001), and SMS through a Nigerian provider on the DND route becomes the fallback.

## Consequences

- Nobody has yet confirmed that an installed PWA can open an `sms:` link with the message (and several recipients) already filled in. It must be tested on Tecno, Infinix, itel and Samsung phones before the Support Circle work is built on it. The fallback is to copy the message to the clipboard and open the SMS app with the recipient filled in. The test is done: see [Device test: outbound links from the installed PWA](../device-test-outbound-links.md).
- Sign-in cannot use SMS codes. It uses an email one-time code or Google sign-in instead.
