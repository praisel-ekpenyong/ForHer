import { describe, expect, it } from "vitest";
import { jsonFilename, pdfFilename, shareOrDownload, type ShareEnvironment } from "./share.ts";

/**
 * Sharing a generated file (issue #17): the Web Share API where the phone
 * supports sharing files (to WhatsApp and the like), the download fallback
 * everywhere else. Cancelling the share sheet sends nothing and downloads
 * nothing. The environment is the seam, so each branch is faked here and
 * the real one is exercised by Playwright.
 */

function fakeEnv(outcome: "shared" | "unavailable" | "cancelled" | "broken"): ShareEnvironment & {
  downloaded: Array<{ filename: string }>;
  sharedFiles: File[];
} {
  const downloaded: Array<{ filename: string }> = [];
  const sharedFiles: File[] = [];
  return {
    downloaded,
    sharedFiles,
    shareFile: (file) => {
      sharedFiles.push(file);
      if (outcome === "unavailable") return null;
      if (outcome === "cancelled") {
        const abort = new Error("cancelled");
        abort.name = "AbortError";
        return Promise.reject(abort);
      }
      if (outcome === "broken") return Promise.reject(new Error("share sheet exploded"));
      return Promise.resolve();
    },
    download: (_blob, filename) => {
      downloaded.push({ filename });
    },
  };
}

describe("shareOrDownload", () => {
  it("shares the file where the Web Share API can take files", async () => {
    const env = fakeEnv("shared");
    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    await expect(shareOrDownload(blob, "report.pdf", env)).resolves.toBe("shared");
    expect(env.downloaded).toEqual([]);
    expect(env.sharedFiles).toHaveLength(1);
    expect(env.sharedFiles[0]).toMatchObject({ name: "report.pdf", type: "application/pdf" });
  });

  it("downloads instead where sharing files is unavailable", async () => {
    const env = fakeEnv("unavailable");
    const blob = new Blob(["{}"], { type: "application/json" });
    await expect(shareOrDownload(blob, "data.json", env)).resolves.toBe("downloaded");
    expect(env.sharedFiles).toHaveLength(1);
    expect(env.downloaded).toEqual([{ filename: "data.json" }]);
  });

  it("sends nothing and downloads nothing when she cancels the share sheet", async () => {
    const env = fakeEnv("cancelled");
    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    await expect(shareOrDownload(blob, "report.pdf", env)).resolves.toBe("cancelled");
    expect(env.downloaded).toEqual([]);
  });

  it("falls back to downloading when the share sheet itself fails", async () => {
    const env = fakeEnv("broken");
    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    await expect(shareOrDownload(blob, "report.pdf", env)).resolves.toBe("downloaded");
    expect(env.downloaded).toEqual([{ filename: "report.pdf" }]);
  });

  it("never downloads when sharing worked", async () => {
    const env = fakeEnv("shared");
    let downloads = 0;
    env.download = () => { downloads += 1; };
    await shareOrDownload(new Blob(["x"]), "x.pdf", env);
    expect(downloads).toBe(0);
  });
});

describe("file names", () => {
  it("names the Doctor Report for the range it covers", () => {
    expect(pdfFilename("2026-11-01", "2026-12-10")).toBe("forher-doctor-report-2026-11-01-to-2026-12-10.pdf");
  });

  it("names the raw export for the day she made it", () => {
    expect(jsonFilename("2026-12-10T10:00:00.000Z")).toBe("forher-data-2026-12-10.json");
  });
});
