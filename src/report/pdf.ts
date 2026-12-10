import { i18n } from "../i18n/i18n.ts";
import type { DoctorReport } from "./reportData.ts";

/**
 * Writes her Doctor Report as a PDF file, on the phone, from local data
 * (issue #17) — no server, no network, so it works offline.
 *
 * Deliberately hand-rolled with no PDF library: a basic report needs only
 * Helvetica text on A4 pages, and a dependency (a few hundred kilobytes,
 * compressed streams) would cost low-end phones bundle size while making
 * the file's contents hard to check. The streams here are uncompressed,
 * so what she shares is exactly what the tests read back. Text uses the
 * standard Helvetica WinAnsi encoding: ordinary accented letters (é in a
 * name, say) survive; anything the font cannot say becomes "?", where the
 * raw JSON export always keeps her exact words.
 */

interface PdfLine {
  text: string;
  size: number;
  bold: boolean;
  /** Extra points of space before this line (0 for ordinary body lines). */
  before: number;
}

const PAGE_HEIGHT = 842;
const MARGIN = 48;
const TOP = PAGE_HEIGHT - MARGIN;
const LEADING = 1.4;

/** Windows-1252 bytes for the few punctuation marks Latin-1 has no code for. */
const WINANSI_EXTRA: ReadonlyMap<string, number> = new Map([
  ["\u20AC", 0x80],
  ["\u2018", 0x91],
  ["\u2019", 0x92],
  ["\u201C", 0x93],
  ["\u201D", 0x94],
  ["\u2022", 0x95],
  ["\u2013", 0x96],
  ["\u2014", 0x97],
  ["\u2026", 0x85],
]);

/** `text` as a PDF literal string: WinAnsi bytes, with \ ( ) escaped. */
function pdfString(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0x3f;
    let byte: number;
    if (code < 0x20 || code === 0x7f) byte = 0x20;
    else if (code <= 0xff) byte = code;
    else byte = WINANSI_EXTRA.get(char) ?? 0x3f;
    const asChar = String.fromCharCode(byte);
    out += asChar === "\\" || asChar === "(" || asChar === ")" ? `\\${asChar}` : asChar;
  }
  return out;
}

/** Chars that fit across the page at `size`; Helvetica averages ~0.52em per char. */
function maxCharsAt(size: number): number {
  return Math.floor((595 - MARGIN * 2) / (size * 0.52));
}

/** Word-wraps `text` to `maxChars`, hard-splitting a word longer than a line. */
function wrap(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let current = "";
  const flush = () => {
    if (current !== "") lines.push(current);
    current = "";
  };
  for (const word of text.split(" ")) {
    if (word === "") continue;
    if (word.length > maxChars) {
      flush();
      for (let start = 0; start < word.length; start += maxChars) {
        const piece = word.slice(start, start + maxChars);
        if (start + maxChars < word.length) lines.push(piece);
        else current = piece;
      }
    } else if (current === "") current = word;
    else if (current.length + 1 + word.length <= maxChars) current = `${current} ${word}`;
    else {
      flush();
      current = word;
    }
  }
  flush();
  return lines.length > 0 ? lines : [""];
}

/** Every line the report says, before wrapping and pagination. */
function reportLines(report: DoctorReport): PdfLine[] {
  const lines: PdfLine[] = [
    { text: i18n.t("report.pdf.title"), size: 20, bold: true, before: 0 },
  ];
  if (report.displayName !== null) {
    lines.push({ text: i18n.t("report.pdf.name", { name: report.displayName }), size: 11, bold: false, before: 8 });
  }
  lines.push({
    text: i18n.t("report.pdf.period", { from: report.from, to: report.to }),
    size: 11,
    bold: false,
    before: 0,
  });
  if (report.typicalCycleLength !== null) {
    lines.push({
      text: i18n.t("report.pdf.usualCycle", { days: report.typicalCycleLength }),
      size: 11,
      bold: false,
      before: 0,
    });
  }

  lines.push({ text: i18n.t("report.pdf.cyclesHeading"), size: 13, bold: true, before: 16 });
  if (report.cycles.length === 0) {
    lines.push({ text: i18n.t("report.pdf.noCycles"), size: 11, bold: false, before: 4 });
  }
  for (const cycle of report.cycles) {
    lines.push({
      text: i18n.t("report.pdf.cycle", { start: cycle.start, days: cycle.lengthDays }),
      size: 11,
      bold: false,
      before: 4,
    });
  }

  lines.push({ text: i18n.t("report.pdf.periodDaysHeading"), size: 13, bold: true, before: 16 });
  lines.push({
    text: report.periodDays.length > 0 ? report.periodDays.join(", ") : i18n.t("report.pdf.noPeriodDays"),
    size: 11,
    bold: false,
    before: 4,
  });

  lines.push({ text: i18n.t("report.pdf.dailyLogHeading"), size: 13, bold: true, before: 16 });
  if (report.days.length === 0) {
    lines.push({ text: i18n.t("report.pdf.noDays"), size: 11, bold: false, before: 4 });
  }
  for (const day of report.days) {
    lines.push({ text: day.date, size: 11, bold: true, before: 12 });
    if (day.flow !== null) lines.push({ text: i18n.t("report.pdf.flow", { flow: day.flow }), size: 11, bold: false, before: 2 });
    if (day.painScore !== null) lines.push({ text: i18n.t("report.pdf.pain", { score: day.painScore }), size: 11, bold: false, before: 2 });
    if (day.painLocations.length > 0) {
      lines.push({ text: i18n.t("report.pdf.painLocations", { locations: day.painLocations.join(", ") }), size: 11, bold: false, before: 2 });
    }
    if (day.symptoms.length > 0) {
      lines.push({ text: i18n.t("report.pdf.symptoms", { symptoms: day.symptoms.join(", ") }), size: 11, bold: false, before: 2 });
    }
    if (day.mood !== null) lines.push({ text: i18n.t("report.pdf.mood", { mood: day.mood }), size: 11, bold: false, before: 2 });
    if (day.painReliefTaken !== null) {
      lines.push({
        text: i18n.t("report.pdf.painRelief", { taken: day.painReliefTaken ? i18n.t("report.pdf.yes") : i18n.t("report.pdf.no") }),
        size: 11,
        bold: false,
        before: 2,
      });
    }
    if (day.notes !== null) lines.push({ text: i18n.t("report.pdf.notes", { notes: day.notes }), size: 11, bold: false, before: 2 });
  }
  return lines;
}

/** One page's content stream: each line placed absolutely, so layout is exact. */
function paginate(lines: readonly PdfLine[]): string[] {
  const pages: string[] = [];
  let stream = "";
  let y = TOP;
  for (const line of lines) {
    const advance = line.size * LEADING;
    y -= line.before;
    if (y - advance < MARGIN) {
      pages.push(stream);
      stream = "";
      y = TOP;
    }
    y -= advance;
    const font = line.bold ? 2 : 1;
    stream += `BT /F${font} ${line.size} Tf 1 0 0 1 ${MARGIN} ${y} Tm (${pdfString(line.text)}) Tj ET\n`;
  }
  pages.push(stream);
  return pages;
}

/** Her Doctor Report as PDF bytes, ready to share or save as a file. */
export function doctorReportPdf(report: DoctorReport): Uint8Array<ArrayBuffer> {
  const wrapped: PdfLine[] = [];
  for (const line of reportLines(report)) {
    const [first, ...rest] = wrap(line.text, maxCharsAt(line.size));
    wrapped.push({ ...line, text: first ?? "" });
    for (const extra of rest) wrapped.push({ ...line, text: extra, before: 0 });
  }
  const streams = paginate(wrapped);

  // Object numbers: 1 catalog, 2 pages, 3 font, 4 bold font, then per page
  // a Page object and its content stream.
  const objects: string[] = [];
  const pageObject = (index: number) => 5 + index * 2;
  const contentObject = (index: number) => 6 + index * 2;
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] =
    `<< /Type /Pages /Kids [${streams.map((_, index) => `${pageObject(index)} 0 R`).join(" ")}] /Count ${streams.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  streams.forEach((stream, index) => {
    objects[pageObject(index)] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObject(index)} 0 R >>`;
    objects[contentObject(index)] = `<< /Length ${stream.length} >>\nstream\n${stream}endstream`;
  });

  let pdf = `%PDF-1.4\n%${String.fromCharCode(0xe2, 0xe3, 0xcf, 0xd3)}\n`;
  const offsets: number[] = [];
  for (let number = 1; number < objects.length; number += 1) {
    offsets[number] = pdf.length;
    pdf += `${number} 0 obj\n${objects[number] ?? ""}\nendobj\n`;
  }
  const xrefAt = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let number = 1; number < objects.length; number += 1) {
    pdf += `${String(offsets[number]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

  // Every char above is a byte value (WinAnsi), so char codes are the bytes.
  const bytes = new Uint8Array(pdf.length);
  for (let index = 0; index < pdf.length; index += 1) bytes[index] = pdf.charCodeAt(index) & 0xff;
  return bytes;
}
