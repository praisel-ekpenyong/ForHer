---
status: proposed
---

# Supabase hosted in London

The backend is Supabase (Postgres with row-level security, auth, Edge Functions and scheduled jobs), hosted in eu-west-2 (London) because Supabase has no Africa region. In v1 the User signs in with an email one-time code or with Google, so no SMS provider is needed (ADR-0008). When ForHer starts sending messages, WhatsApp goes directly through Meta's WhatsApp Cloud API, and SMS goes through a Nigerian provider (Termii, with Africa's Talking as backup) on the DND route. Twilio costs about 60× more per SMS to Nigeria and does not support two-way SMS there. Status stays "proposed" until a Nigerian data-protection lawyer confirms that storing Nigerian health data in the UK meets NDPA's rules on cross-border transfer.
