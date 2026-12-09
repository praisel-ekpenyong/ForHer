# Our own sync, and as few companies handling health data as possible

Her data lives on her phone (Dexie/IndexedDB) and syncs to Supabase through our own small sync layer: an outbox of changes pushed to the server, a pull of anything newer than the last sync, and the most recent edit to a record wins. We do not use PowerSync, ElectricSQL or RxDB. Each User is the only person writing her own data, so conflicts are rare and the sync stays small. Every extra sync vendor would also be another company processing sensitive health data under NDPA.

## Consequences

- In v1 the only companies that handle User data are Supabase and the email provider that delivers sign-in codes. Google sees only the sign-in itself, for Users who choose Google sign-in. No advertising, analytics or attribution SDK is ever added to the app. Flo's FTC settlement and the 2025 verdict against Meta both came from such SDKs.
- Pilot analytics are first-party only and never carry health details.
- Health data is not end-to-end encrypted in the pilot, and nothing we publish may claim that it is. Revisit before public launch.
