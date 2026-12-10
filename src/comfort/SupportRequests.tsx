import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { withPatience } from "../app/patience.ts";
import { useClock, useDispatch } from "../app/services.tsx";
import { backendConfigured } from "../backend/backend.ts";
import { useCircleMembers, type CircleMember } from "../circle/circleMembers.ts";
import { messageLink } from "../circle/links.ts";
import { locationPermission, positionIfAllowed, type Position } from "../location/location.ts";
import { supabaseSupportRequestRegistrar } from "../sync/supabaseSupportRequestServer.ts";
import { type SupportRequestKind } from "../support-requests/composer.ts";
import {
  copyTextToClipboard,
  sendMedicalHelpRequest,
  sendSupportRequest,
  supportRequestUses,
  useSupportRequestRecords,
} from "../support-requests/supportRequests.ts";
import { mostUsedFirst } from "./ordering.ts";
import { loadLastKnownPosition } from "./preferences.ts";
import { CheckIcon, MessageIcon, PhoneIcon, PinIcon, PlusIcon } from "../ui/icons.tsx";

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
 *
 * Below them, the Medical Help Request (issue #13): one tap opens one group
 * SMS to every Circle Member with her location attached by default, and
 * afterwards this section offers live location on WhatsApp with one member,
 * 112, and points to the hospitals listed further down Comfort Mode.
 *
 * Her recent requests (Sent / On it) deliberately do not render here:
 * Comfort Mode bypasses App Lock and shows nothing from her history
 * (GLOSSARY), so that list lives on Home (RecentRequests.tsx, #61). The
 * Medical Help follow-up above stays: it is part of sending, not history.
 */
export function SupportRequests(props: { chosenKinds: readonly SupportRequestKind[] }) {
  const members = useCircleMembers();
  const records = useSupportRequestRecords();
  if (!members || !records) return null;
  return (
    <SupportRequestButtons
      chosenKinds={props.chosenKinds}
      members={members}
      uses={supportRequestUses(records)}
    />
  );
}

function SupportRequestButtons(props: {
  chosenKinds: readonly SupportRequestKind[];
  members: readonly CircleMember[];
  uses: ReadonlyMap<string, number>;
}) {
  const { t } = useTranslation();
  const clock = useClock();
  const dispatch = useDispatch();
  const [orderedKinds] = useState(() => mostUsedFirst(props.chosenKinds, props.uses));
  const [kind, setKind] = useState<SupportRequestKind | undefined>(orderedKinds[0]);
  const [attachLocation, setAttachLocation] = useState(false);
  const [sending, setSending] = useState(false);
  // A Medical Help Request attaches her location by default (issue #13,
  // story 68); she can turn it off for this send with the switch below.
  const [includeLocation, setIncludeLocation] = useState(true);
  const [medicalSending, setMedicalSending] = useState(false);
  const [medicalSent, setMedicalSent] = useState(false);

  if (!kind) return null;

  const send = async (member: CircleMember, forKind: SupportRequestKind = kind) => {
    if (sending) return;
    setSending(true);
    try {
      const position = attachLocation ? await attachablePosition() : null;
      await sendSupportRequest(
        { kind: forKind, recipients: [member], attachLocation, position, online: navigator.onLine },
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

  const sendMedicalHelp = async () => {
    if (medicalSending || props.members.length === 0) return;
    setMedicalSending(true);
    try {
      const position = includeLocation ? await attachablePosition() : null;
      await sendMedicalHelpRequest(
        { recipients: props.members, attachLocation: includeLocation, position, online: navigator.onLine },
        {
          dispatch,
          registrar: backendConfigured ? supabaseSupportRequestRegistrar : null,
          now: clock.now(),
          origin: window.location.origin,
        },
      );
      setMedicalSent(true);
    } catch {
      // As with an everyday request, the record is kept on this phone either
      // way; if opening her messages app failed there is nothing more
      // Comfort Mode can do for her now.
    } finally {
      setMedicalSending(false);
    }
  };

  // After a Medical Help Request: open WhatsApp to one Circle Member with a
  // message ready, where she shares her live location herself (story 70).
  // The message is copied first as a silent backup, as with any request.
  const shareLiveLocation = async (member: CircleMember) => {
    const text = t("comfort.liveLocationMessage");
    try {
      await copyTextToClipboard(text);
    } catch {
      // Silent backup only: it must never stop WhatsApp opening.
    }
    dispatch.open(messageLink({ phone: member.phone, channel: "whatsapp" }, text));
  };

  return (
    <section aria-labelledby="support-requests" className="flex flex-col gap-4">
      <h2 id="support-requests" className="h-section">{t("comfort.supportRequestsHeading")}</h2>
      {props.members.length === 0 ? (
        <div className="panel flex flex-col items-start gap-3">
          <p>{t("comfort.noOneYet")}</p>
          <Link to="/circle" className="btn btn-secondary">
            <PlusIcon />
            {t("circle.add")}
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {orderedKinds.map((candidate) => (
              <button
                key={candidate}
                type="button"
                aria-pressed={kind === candidate}
                onClick={() => { setKind(candidate); }}
                className="chip"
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
            className="switch self-start"
          >
            <span className="switch-track" aria-hidden="true" />
            <PinIcon className="size-[1.125rem] shrink-0 text-ink-soft" />
            {t("comfort.attachLocation")}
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
                <MemberInitial name={member.name} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{member.name}</span>
                  <span className="text-sm text-muted">{t(`circle.channels.${member.channel}`)}</span>
                </span>
                <MessageIcon className="size-5 shrink-0 text-ink" />
              </button>
            ))}
          </div>
          <section
            aria-labelledby="medical-help"
            className="mt-2 flex flex-col gap-3 rounded-[var(--radius-panel)] border-[1.5px] border-crimson-600 bg-surface p-5"
          >
            <h3 id="medical-help" className="h-section">{t("comfort.medicalHelpHeading")}</h3>
            <p className="text-muted">{t("comfort.medicalHelpHint")}</p>
            <button
              type="button"
              role="switch"
              aria-checked={includeLocation}
              onClick={() => { setIncludeLocation(!includeLocation); }}
              className="switch self-start"
            >
              <span className="switch-track" aria-hidden="true" />
              <PinIcon className="size-[1.125rem] shrink-0 text-ink-soft" />
              {t("comfort.medicalLocation")}
            </button>
            <button
              type="button"
              disabled={medicalSending}
              onClick={() => { void sendMedicalHelp(); }}
              className="btn btn-danger btn-block"
            >
              <MessageIcon />
              {t("circle.form.kinds.medical-help")}
            </button>
            {medicalSent && (
              <section aria-labelledby="medical-help-follow-up" className="panel mt-1 flex flex-col gap-3">
                <h3 id="medical-help-follow-up" className="h-sub">{t("comfort.liveLocationHeading")}</h3>
                <p className="note-ok">
                  <CheckIcon className="mt-0.5 size-5 shrink-0" />
                  <span>{t("comfort.medicalHelpSent")}</span>
                </p>
                <p className="text-muted">{t("comfort.liveLocationWhy")}</p>
                <div className="flex flex-col gap-2">
                  {props.members.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      aria-label={t("comfort.liveLocationWith", { name: member.name })}
                      onClick={() => { void shareLiveLocation(member); }}
                      className={memberButton}
                    >
                      <MemberInitial name={member.name} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-semibold">{member.name}</span>
                        <span className="text-sm text-muted">{t("comfort.liveLocationHeading")}</span>
                      </span>
                      <PinIcon className="size-5 shrink-0 text-ink-soft" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => { dispatch.open("tel:112"); }}
                  className="btn btn-danger btn-block"
                >
                  <PhoneIcon />
                  {t("comfort.call112")}
                </button>
                <p className="text-muted">{t("comfort.medicalHospitalsBelow")}</p>
              </section>
            )}
          </section>
        </>
      )}
    </section>
  );
}

const memberButton =
  "panel panel-action flex min-h-[4.25rem] w-full items-center gap-3.5 px-4 py-3 text-left disabled:opacity-60";

/** The first letter of a Circle Member's name, as a round mark beside it. */
export function MemberInitial(props: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-10 shrink-0 place-items-center rounded-full border border-line-strong bg-canvas text-[1.0625rem] font-semibold text-ink"
    >
      {props.name.trim().charAt(0).toLocaleUpperCase()}
    </span>
  );
}
