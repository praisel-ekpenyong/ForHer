import { useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { requestTextFor, type AcknowledgementRequestInfo } from "./acknowledgement.ts";
import { supabaseAcknowledgementServer } from "./supabaseAcknowledgementServer.ts";

/**
 * The Acknowledgement page (issue #12; spec, module 5): the public page a
 * Circle Member with a smartphone reaches from the "On it" link in a
 * Support Request message — no account, no sign-in, and nothing from the
 * User's health history (ADR-0001). It shows only her display name and the
 * discreet request text, and one button. An expired (24 hours) or unknown
 * token shows the same neutral message as a link that cannot be reached,
 * so the page alone never says whether a request like it ever existed.
 */

type PageState =
  | { status: "loading" }
  | { status: "invalid" }
  | { status: "ready"; info: AcknowledgementRequestInfo }
  | { status: "done"; info: AcknowledgementRequestInfo };

const button =
  "rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-50";

export function AcknowledgementPage() {
  const { t } = useTranslation();
  const params = useParams({ strict: false });
  const token = typeof params.token === "string" ? params.token : "";
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabaseAcknowledgementServer
      .lookup(token)
      .then((info) => {
        if (!cancelled) setState(info ? { status: "ready", info } : { status: "invalid" });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "invalid" });
      });
    return () => { cancelled = true; };
  }, [token]);

  const onIt = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const info = await supabaseAcknowledgementServer.acknowledge(token);
      setState(info ? { status: "done", info } : { status: "invalid" });
    } catch {
      setState({ status: "invalid" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-8">
      {state.status === "loading" && <p role="status">{t("acknowledgement.loading")}</p>}
      {state.status === "invalid" && (
        <>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">
            {t("acknowledgement.invalidHeading")}
          </h1>
          <p className="text-lg">{t("acknowledgement.invalidBody")}</p>
        </>
      )}
      {state.status === "ready" && (
        <>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">
            {state.info.displayName}
          </h1>
          <p className="text-lg">{requestTextFor(state.info)}</p>
          {state.info.acknowledged ? (
            <p>{t("acknowledgement.alreadyBody", { name: state.info.displayName })}</p>
          ) : (
            <button type="button" disabled={busy} onClick={() => { void onIt(); }} className={button}>
              {t("acknowledgement.onIt")}
            </button>
          )}
        </>
      )}
      {state.status === "done" && (
        <>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">
            {t("acknowledgement.doneHeading")}
          </h1>
          <p className="text-lg">{t("acknowledgement.doneBody", { name: state.info.displayName })}</p>
        </>
      )}
    </main>
  );
}
