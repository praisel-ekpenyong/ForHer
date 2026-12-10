import { useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { requestTextFor, type AcknowledgementRequestInfo } from "./acknowledgement.ts";
import { supabaseAcknowledgementServer } from "./supabaseAcknowledgementServer.ts";
import { CheckIcon, MessageIcon } from "../ui/icons.tsx";
import { Screen } from "../ui/Screen.tsx";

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

  if (state.status === "loading") {
    return (
      <Screen title={null}>
        <p role="status" className="text-muted">{t("acknowledgement.loading")}</p>
      </Screen>
    );
  }
  if (state.status === "invalid") {
    return (
      <Screen title={t("acknowledgement.invalidHeading")}>
        <p className="panel text-lg">{t("acknowledgement.invalidBody")}</p>
      </Screen>
    );
  }
  if (state.status === "done") {
    return (
      <Screen title={t("acknowledgement.doneHeading")}>
        <p className="note-ok text-lg">
          <CheckIcon className="mt-1 size-5 shrink-0" />
          {t("acknowledgement.doneBody", { name: state.info.displayName })}
        </p>
      </Screen>
    );
  }
  return (
    <Screen title={state.info.displayName}>
      <div className="panel flex flex-col gap-5">
        <p className="flex gap-3 text-xl font-medium leading-snug">
          <MessageIcon className="mt-1 size-6 shrink-0 text-ink-soft" />
          {requestTextFor(state.info)}
        </p>
        {state.info.acknowledged ? (
          <p className="note-ok">
            <CheckIcon className="mt-0.5 size-5 shrink-0" />
            {t("acknowledgement.alreadyBody", { name: state.info.displayName })}
          </p>
        ) : (
          <button type="button" disabled={busy} onClick={() => { void onIt(); }} className="btn btn-block min-h-[3.75rem] bg-sage-600 text-lg text-white hover:bg-sage-700">
            <CheckIcon className="size-6" />
            {t("acknowledgement.onIt")}
          </button>
        )}
      </div>
    </Screen>
  );
}
