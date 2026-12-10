/**
 * Sharing a generated file (issue #17): through the Web Share API where
 * the phone can share files — a Doctor Report can go straight to WhatsApp
 * or her doctor's app — and by download everywhere else. Cancelling the
 * share sheet is respected: nothing is sent and nothing is downloaded.
 * The file is made on the phone (pdf.ts, exportData.ts); sharing it moves
 * no data through ForHer's servers (ADR-0005: few processors).
 */

export type ShareOutcome = "shared" | "downloaded" | "cancelled";

export interface ShareEnvironment {
  /**
   * Opens the system share sheet for `file`; null when this browser cannot
   * share files at all. Rejects with an AbortError when she cancels.
   */
  shareFile(file: File): Promise<void> | null;
  /** Saves `blob` as a downloaded file called `filename`. */
  download(blob: Blob, filename: string): void;
}

function isCancellation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  );
}

/** Shares `blob` if she can, downloads it if not. One download at most. */
export async function shareOrDownload(
  blob: Blob,
  filename: string,
  env: ShareEnvironment,
): Promise<ShareOutcome> {
  const file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
  const sharing = env.shareFile(file);
  if (sharing) {
    try {
      await sharing;
      return "shared";
    } catch (error) {
      if (isCancellation(error)) return "cancelled";
      // The share sheet failing must not strand her without her file.
    }
  }
  env.download(blob, filename);
  return "downloaded";
}

/** The browser's own share environment: Web Share where available, else download. */
export function defaultShareEnvironment(): ShareEnvironment {
  return {
    shareFile: (file) => {
      const nav = navigator as unknown as {
        canShare?: (data: { files?: File[] }) => boolean;
        share?: (data: { files: File[]; title: string }) => Promise<void>;
      };
      if (!nav.share || !nav.canShare?.({ files: [file] })) return null;
      return nav.share({ files: [file], title: file.name });
    },
    download: (blob, filename) => {
      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        URL.revokeObjectURL(url);
      }
    },
  };
}

/** The Doctor Report file name for a range: `forher-doctor-report-2026-11-01-to-2026-12-10.pdf`. */
export function pdfFilename(from: string, to: string): string {
  return `forher-doctor-report-${from}-to-${to}.pdf`;
}

/** The raw export file name for a day: `forher-data-2026-12-10.json`. */
export function jsonFilename(exportedAtIso: string): string {
  return `forher-data-${exportedAtIso.slice(0, 10)}.json`;
}
