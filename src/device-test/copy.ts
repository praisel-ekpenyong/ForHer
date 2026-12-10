/**
 * All wording for the hidden device test, in one place. This is deliberately
 * separate from the production i18n resources: the page is temporary test
 * rigging, is removed with this module before #33 merges, and must never ship
 * in the production bundle.
 */
export const DEVICE_TEST_COPY = {
  title: "Device test",
  intro: "Tap each row on the phone. It records what opened, then copy the report at the end.",
  deviceHeading: "This device",
  messageHeading: "Message being sent",
  rowsHeading: "Tap each one",
  notePlaceholder: "Your note",
  reportHeading: "Report",
  reportLabel: "Test report",
  reportHeader: "Row | Tapped at | Note",
  notTapped: "not tapped",
  copyReport: "Copy report",
  reset: "Reset",
  copied: "Copied.",
  copyFailed: "Couldn't copy automatically. Select the report and copy it by hand.",
  webShareUnsupported: "Web Share of files not supported",
  shared: "Shared",
  notShared: "Not shared",
  fileName: "forher-device-test.pdf",
  documentTitle: "ForHer device test",
  pdfSubtitle: "Sample Support Request attachment",
  supportRequestGreeting: "Hi, I'm not feeling well today. Could you check on me when you can?",
  supportRequestOnIt: "On it",
  supportRequestWhere: "Where I am",
  reportDevice: "Device",
  reportPage: "Page",
  reportStarted: "Started",
  rowLabels: {
    smsSingle: "SMS to one person, message filled in",
    smsComma: "SMS to two people (comma), message filled in",
    smsSemicolon: "SMS to two people (semicolon), message filled in",
    waMe: "WhatsApp, message filled in",
    tel: "Phone call",
    webShare: "Share a small PDF on WhatsApp (Web Share)",
  },
} as const;

export function noteLabel(label: string): string {
  return `Note for ${label}`;
}

export function notSharedDetail(message: string): string {
  return `Not shared: ${message}`;
}
