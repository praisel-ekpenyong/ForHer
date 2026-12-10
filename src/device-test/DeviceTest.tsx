import { useState } from "react";
import { useClock, useDispatch } from "../app/services.tsx";
import { supportRequestMessage, testRows } from "./links.ts";
import { buildSamplePdf } from "./pdf.ts";

/**
 * Hidden device test for #02: one tap target per outbound link shape, using
 * the same Dispatch the app uses. Every tap is recorded and the whole run can
 * be copied as a text report. Test-only; removed before #33 merges.
 */

interface Outcome {
  at: string;
  note: string;
}

const STORAGE_KEY = "forher-device-test-report";

function readOutcomes(): ReadonlyMap<string, Outcome> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as Record<string, Outcome>;
    return new Map(Object.entries(parsed));
  } catch {
    return new Map();
  }
}

function buildReport(
  device: string,
  pageUrl: string,
  startedAt: string,
  outcomes: ReadonlyMap<string, Outcome>,
): string {
  return [
    `Device: ${device}`,
    "ForHer device test",
    `Page: ${pageUrl}`,
    `Started: ${startedAt}`,
    "",
    "Format | Tapped at | Note",
    ...testRows().map((row) => {
      const outcome = outcomes.get(row.id);
      return `${row.id} | ${outcome?.at ?? "not tapped"} | ${outcome?.note ?? ""}`;
    }),
  ].join("\n");
}

export function DeviceTest() {
  const dispatch = useDispatch();
  const clock = useClock();
  const [outcomes, setOutcomes] = useState(readOutcomes);
  const [startedAt] = useState(() => clock.now().toISOString());
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const device = navigator.userAgent;
  const report = buildReport(device, document.URL, startedAt, outcomes);

  const record = (id: string, note: string) => {
    setOutcomes((current) => {
      const next = new Map(current).set(id, { at: clock.now().toISOString(), note });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(next)));
      return next;
    });
  };

  const open = (id: string, link: string) => {
    dispatch.open(link);
    record(id, "");
  };

  const sharePdf = async () => {
    const file = new File([buildSamplePdf()], "forher-device-test.pdf", { type: "application/pdf" });
    if (
      typeof navigator.share !== "function" ||
      typeof navigator.canShare !== "function" ||
      !navigator.canShare({ files: [file] })
    ) {
      record("web-share-pdf", "Web Share of files not supported");
      return;
    }
    try {
      await navigator.share({ files: [file], title: "ForHer device test" });
      record("web-share-pdf", "Shared");
    } catch (error) {
      record("web-share-pdf", error instanceof Error ? `Not shared: ${error.message}` : "Not shared");
    }
  };

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  const reset = () => {
    localStorage.removeItem(STORAGE_KEY);
    setOutcomes(new Map());
    setCopyState("idle");
  };

  const button = "rounded-2xl bg-berry-700 px-5 py-3 text-left font-semibold text-white active:bg-berry-800";

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">Device test</h1>
        <p>Tap each row on the phone. It records what opened, then copy the report at the end.</p>
      </header>

      <section aria-labelledby="device" className="flex flex-col gap-2">
        <h2 id="device" className="text-xl font-semibold">This device</h2>
        <p data-testid="device-string" className="break-all rounded-xl bg-white p-3 text-sm shadow-sm">
          {device}
        </p>
      </section>

      <section aria-labelledby="message" className="flex flex-col gap-2">
        <h2 id="message" className="text-xl font-semibold">Message being sent</h2>
        <pre className="overflow-x-auto rounded-xl bg-white p-3 text-sm shadow-sm">{supportRequestMessage()}</pre>
      </section>

      <section aria-labelledby="rows" className="flex flex-col gap-3">
        <h2 id="rows" className="text-xl font-semibold">Tap each one</h2>
        {testRows().map((row) => {
          const outcome = outcomes.get(row.id);
          return (
            <div key={row.id} className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  if (row.link) open(row.id, row.link);
                  else void sharePdf();
                }}
                className={button}
              >
                {row.label}
              </button>
              {outcome && (
                <p data-testid={`row-${row.id}`} className="text-sm">
                  {outcome.at}
                  {outcome.note ? ` — ${outcome.note}` : ""}
                </p>
              )}
            </div>
          );
        })}
      </section>

      <section aria-labelledby="report" className="flex flex-col gap-2">
        <h2 id="report" className="text-xl font-semibold">Report</h2>
        <textarea
          readOnly
          value={report}
          rows={12}
          aria-label="Test report"
          className="rounded-xl border border-ink-700/40 bg-white p-3 font-mono text-xs"
        />
        <div className="flex gap-3">
          <button type="button" onClick={() => { void copyReport(); }} className={button}>
            Copy report
          </button>
          <button
            type="button"
            onClick={reset}
            className="rounded-2xl border-2 border-berry-700 px-5 py-3 font-semibold text-berry-800"
          >
            Reset
          </button>
        </div>
        {copyState === "copied" && <p role="status">Copied.</p>}
        {copyState === "failed" && (
          <p role="status">Couldn't copy automatically. Select the report and copy it by hand.</p>
        )}
      </section>
    </main>
  );
}
