import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { withPatience } from "../app/patience.ts";
import { useClock, useDispatch } from "../app/services.tsx";
import { backendConfigured } from "../backend/backend.ts";
import { useCircleMembers, type CircleMember } from "../circle/circleMembers.ts";
import { locationPermission, positionIfAllowed, type Position } from "../location/location.ts";
import { supabaseSupportRequestRegistrar } from "../sync/supabaseSupportRequestServer.ts";
import type { SupportRequestKind } from "../support-requests/composer.ts";
import {
  sendSupportRequest,
  supportRequestUses,
  useSupportRequestRecords,
} from "../support-requests/supportRequests.ts";
import { mostUsedFirst } from "./ordering.ts";
import { loadLastKnownPosition } from "./preferences.ts";

/** How long an attached location may take to arrive before the remembered place is used instead. */
const ATTACH_POSITION_PATIENCE_MS = 1_000;

/**
 * Where she is, for attaching to a Support Request: a fresh read when she
 * already allowed location, and otherwise the place remembered from setup —
 * never a read that could prompt her now, and never anything at all once she
 * has denied (the same settled answer ComfortMode.tsx gives for hospitals).
 */
async function attachablePosition(): Promise<Position | null> {
  const remembered = await loadLastKnownPosition();
  const permission = await withPatience(locationPermission(), ATTACH_POSITION_PATIENCE_MS, "unknown" as const);
  if (permission === "denied") return null;
  if (permission === "granted") {
    const position = await withPatience(positionIfAllowed(), ATTACH_POSITION_PATIENCE_MS, null);
    if (position) return position;
  }
  return remembered;
}

/**
 * Asking for help from Comfort Mode (issue #11): the Support Request kinds
 * she chose in setup, most used first, and her Circle Members by name. One
 * tap on a person composes that request to them and opens WhatsApp or SMS
 * with it ready (ADR-0008); "Attach my location" is hers to turn on for
 * this send. The order is fixed as the section first shows, so a tap always
 * asks for the help under her finger.
 */
export function SupportRequests(props: { chosenKinds: readonly SupportRequestKind[] }) {
  const members = useCircleMembers();
  const records = useSupportRequestRecords();
  if (!members || !records) return null;
  return <SupportRequestButtons chosenKinds={props.chosenKinds} members={members} uses={supportRequestUses(records)} />;
}

function SupportRequestButtons(props: {
  chosenKinds: readonly SupportRequestKind[];
  members: readonly CircleMember[];
  uses: ReadonlyMap<SupportRequestKind, number>;
}) {
  const { t } = useTranslation();
  const clock = useClock();
  const dispatch = useDispatch();
  const [orderedKinds] = useState(() => mostUsedFirst(props.chosenKinds, props.uses));
  const [kind, setKind] = useState<SupportRequestKind | undefined>(orderedKinds[0]);
  const [attachLocation, setAttachLocation] = useState(false);
  const [sending, setSending] = useState(false);

  if (!kind) return null;

  const send = async (member: CircleMember) => {
    if (sending) return;
    setSending(true);
    try {
      const position = attachLocation ? await attachablePosition() : null;
      await sendSupportRequest(
        { kind, recipients: [member], attachLocation, position, online: navigator.onLine },
        {
          dispatch,
          registrar: backendConfigured ? supabaseSupportRequestRegistrar : null,
          now: clock.now(),
          origin: window.location.origin,
        },
      );
    } catch {
      // The request is kept on this phone either way; if opening her messages
      // app failed there is nothing more Comfort Mode can do for her now.
    } finally {
      setSending(false);
    }
  };

  const kindButton =
    "rounded-full border-2 border-berry-700 px-4 py-2 font-semibold text-berry-800 aria-pressed:bg-berry-700 aria-pressed:text-white";
  const memberButton =
    "flex items-center justify-between gap-3 rounded-2xl bg-white p-4 text-left shadow-sm disabled:opacity-60";

  return (
    <section aria-labelledby="support-requests" className="flex flex-col gap-3">
      <h2 id="support-requests" className="text-2xl font-semibold">{t("comfort.supportRequestsHeading")}</h2>
      {props.members.length === 0 ? (
        <p>
          {t("comfort.noOneYet")}{" "}
          <Link to="/circle" className="font-semibold text-berry-800 underline">{t("circle.add")}</Link>
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {orderedKinds.map((candidate) => (
              <button
                key={candidate}
                type="button"
                aria-pressed={kind === candidate}
                onClick={() => { setKind(candidate); }}
                className={kindButton}
              >
                {t(`circle.form.kinds.${candidate}`)}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={attachLocation}
            onClick={() => { setAttachLocation(!attachLocation); }}
            className="self-start rounded-full border-2 border-berry-700 px-4 py-1 text-sm font-semibold text-berry-800 aria-checked:bg-berry-700 aria-checked:text-white"
          >
            {attachLocation ? "✓ " : ""}{t("comfort.attachLocation")}
          </button>
          <div className="flex flex-col gap-2">
            {props.members.map((member) => (
              <button
                key={member.id}
                type="button"
                disabled={sending}
                onClick={() => { void send(member); }}
                className={memberButton}
              >
                <span className="font-semibold">{member.name}</span>
                <span className="text-sm">{t(`circle.channels.${member.channel}`)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
