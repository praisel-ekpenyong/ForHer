import { useEffect, useRef, useState } from "react";
import { useClock, useDispatch } from "../app/services.tsx";
import { describeDevice, userAgentString } from "./device.ts";
import { supportRequestMessage, testRows, WEB_SHARE_ROW_ID } from "./links.ts";
import { buildSamplePdf } from "./pdf.ts";
import { buildReport, clearSaved, emptyReport, readSaved, saveSaved, type SavedReport } from "./report.ts";

/**
 * Hidden device test for #02: one tap target per outbound link shape, using
 * the same Dispatch the app uses. Every tap is recorded and the whole run can
 * be copied as a text report. Test-only; removed from this PR before it merges.
 *
 * Its copy stays inline rather than in src/i18n/en.ts: the page and its
 * strings are removed before merge and must never reach production.
 */
export function DeviceTest() {
  const dispatch = useDispatch();
  const clock = useClock();
  const [saved, setSaved] = useState<SavedReport>(readSaved);
  const savedRef = useRef(saved);
  const [startedAt] = useState(() => clock.now().toISOString());
  const [device, setDevice] = useState(userAgentString);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    let mounted = true;
    void describeDevice().then((described) => {
      if (mounted) setDevice(described);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const report = buildReport({
    device,
    pageUrl: document.URL,
    startedAt,
    outcomes: saved.outcomes,
    notes: saved.notes,
  });

  const persist = (next: SavedReport) => {
    savedRef.current = next;
    saveSaved(next);
    setSaved(next);
  };

  const record = (id: string, note: string) => {
    const current = savedRef.current;
    persist({ ...current, outcomes: { ...current.outcomes, [id]: { at: clock.now().toISOString(), note } } });
  };

  const setNote = (id: string, note: string) => {
    const current = savedRef.current;
    persist({ ...current, notes: { ...current.notes, [id]: note } });
  };

  const open = (id: string, link: string) => {
    // Save the tap before Dispatch hands the phone to another app, so a
    // navigation or suspension cannot lose it.
    record(id, "");
    dispatch.open(link);
  };

  const sharePdf = async () => {
    const file = new File([buildSamplePdf()], "forher-device-test.pdf", { type: "application/pdf" });
    if (
      typeof navigator.share !== "function" ||
      typeof navigator.canShare !== "function" ||
      !navigator.canShare({ files: [file] })
    ) {
      record(WEB_SHARE_ROW_ID, "Web Share of files not supported");
      return;
    }
    try {
      await navigator.share({ files: [file], title: "ForHer device test" });
      record(WEB_SHARE_ROW_ID, "Shared");
    } catch (error) {
      record(WEB_SHARE_ROW_ID, error instanceof Error ? `Not shared: ${error.message}` : "Not shared");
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
    clearSaved();
    persist(emptyReport());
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
        <pre data-testid="message" className="overflow-x-auto rounded-xl bg-white p-3 text-sm shadow-sm">
          {supportRequestMessage()}
        </pre>
      </section>

      <section aria-labelledby="rows" className="flex flex-col gap-3">
        <h2 id="rows" className="text-xl font-semibold">Tap each one</h2>
        {testRows().map((row) => {
          const outcome = saved.outcomes[row.id];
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
              <input
                type="text"
                value={saved.notes[row.id] ?? ""}
                onChange={(event) => { setNote(row.id, event.currentTarget.value); }}
                aria-label={`Note for ${row.label}`}
                placeholder="Your note"
                className="rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-sm"
              />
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
