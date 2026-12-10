import { DEVICE_TEST_COPY } from "./copy.ts";

/**
 * The link shapes ForHer's composer (#11) will hand to Dispatch, built here so
 * the device test in #02 taps exactly what the app will send.
 *
 * This page is test-only: it ships on PR previews and the e2e build, never in
 * production (see ./enabled.ts), and is removed before #33 merges. Everything
 * is built inside functions, so production can drop the module entirely.
 */

export const PRIMARY_RECIPIENT = "+2348012345678";
export const SECOND_RECIPIENT = "+2348087654321";

/** A stand-in for the tokenised "On it" link the composer registers online. */
export const ON_IT_LINK = "https://forherapp.pages.dev/on-it/device-test-token";
export const MAPS_LINK = "https://www.google.com/maps/search/?api=1&query=9.0765,7.3986";

/**
 * A representative Support Request: discreet wording (no period words), an
 * "On it" https link, a Google Maps link and a line break.
 */
export function supportRequestMessage(): string {
  return [
    DEVICE_TEST_COPY.supportRequestGreeting,
    `${DEVICE_TEST_COPY.supportRequestOnIt}: ${ON_IT_LINK}`,
    `${DEVICE_TEST_COPY.supportRequestWhere}: ${MAPS_LINK}`,
  ].join("\n");
}

export type LinkShapeId = "sms-single" | "sms-comma" | "sms-semicolon" | "wa-me" | "tel";

export interface LinkShape {
  id: LinkShapeId;
  label: string;
  link: string;
}

/** The outbound link shapes the composer produces, one per tap target. */
export function linkShapes(): readonly LinkShape[] {
  const body = encodeURIComponent(supportRequestMessage());
  const whatsappNumber = PRIMARY_RECIPIENT.replace("+", "");
  return [
    {
      id: "sms-single",
      label: DEVICE_TEST_COPY.rowLabels.smsSingle,
      link: `sms:${PRIMARY_RECIPIENT}?body=${body}`,
    },
    {
      id: "sms-comma",
      label: DEVICE_TEST_COPY.rowLabels.smsComma,
      link: `sms:${PRIMARY_RECIPIENT},${SECOND_RECIPIENT}?body=${body}`,
    },
    {
      id: "sms-semicolon",
      label: DEVICE_TEST_COPY.rowLabels.smsSemicolon,
      link: `sms:${PRIMARY_RECIPIENT};${SECOND_RECIPIENT}?body=${body}`,
    },
    {
      id: "wa-me",
      label: DEVICE_TEST_COPY.rowLabels.waMe,
      link: `https://wa.me/${whatsappNumber}?text=${body}`,
    },
    {
      id: "tel",
      label: DEVICE_TEST_COPY.rowLabels.tel,
      link: `tel:${PRIMARY_RECIPIENT}`,
    },
  ];
}

export interface TestRow {
  id: TestRowId;
  label: string;
  /** Absent for Web Share, which shares a file rather than opening a link. */
  link?: string;
}

export const WEB_SHARE_ROW_ID = "web-share-pdf";

export type TestRowId = LinkShapeId | typeof WEB_SHARE_ROW_ID;

/** Every row the report lists, including the Web Share row. */
export function testRows(): readonly TestRow[] {
  return [
    ...linkShapes(),
    { id: WEB_SHARE_ROW_ID, label: DEVICE_TEST_COPY.rowLabels.webShare },
  ];
}
