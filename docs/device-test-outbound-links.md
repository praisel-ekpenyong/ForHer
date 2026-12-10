# Device test: outbound links from the installed PWA

Results of the phone test in #2, which ADR-0008's Consequences asked for. The test checked whether ForHer, installed as a PWA on Nigerian Android phones, can hand a Support Request to the phone's SMS app, WhatsApp and dialler with the message already filled in.

## How it was run

- **Test page:** the hidden `/device-test` route from #33 (PR #34), at the pinned preview <https://07fd6655.forherapp.pages.dev/device-test> (commit `c657ff3`). Each row sends its link through the app's `Dispatch`, the same path the Support Request composer will use.
- **Message:** a representative Support Request: discreet wording, an "On it" link, a Google Maps link and a line break.
- **Phones:** Tecno, Infinix, itel and Samsung, each with its default SMS app and ForHer installed from the preview.
- **Rows:** `sms:` to one recipient with the message; `sms:` to two recipients with commas; `sms:` to two recipients with semicolons; `wa.me` with the message; `tel:`; Web Share of a small PDF to WhatsApp.

## Result

The maintainer ran the test and reported on 10 December 2026 that every row worked.

**This is a summary, not a recorded result.** No copied reports were kept, so this doc does not record:

- the phone models, Android versions, Chrome versions or SMS app names;
- what each row showed, row by row;
- whether the `wa.me` row was tried on a phone without WhatsApp;
- whether the offline checks (airplane mode) were run, or whether SMS still sent with only the mobile signal.

If a later report from a real phone disagrees with this doc, the report wins. Rerun the pinned preview above and add the copied reports to #2.

## Recommendation

Applying the decision rule agreed in #2 to "every row worked":

- **Every format is reliable on all four families.** No family needs the clipboard fallback as its main path.
- **Support Request:** open WhatsApp (`wa.me`) or the SMS app (`sms:`) with the message filled in, as ADR-0008 describes. Before opening either, ForHer copies the message to the clipboard as a silent backup.
- **Medical Help Request:** one group `sms:` link to every Circle Member, as ADR-0008 describes. Separate recipients with commas: both separators worked, and commas are the standard form (RFC 5724).
- **Formats to drop:** none.

The rows that were not confirmed (offline and WhatsApp not installed) matter most for the offline path in ADR-0008. Check them on one phone before the Medical Help Request ships.
