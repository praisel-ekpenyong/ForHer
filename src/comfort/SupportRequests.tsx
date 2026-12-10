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
import { isSupportRequestKind, type SupportRequestKind } from "../support-requests/composer.ts";
import {
  supportRequestStatus,
  useAcknowledgements,
  type AcknowledgementRecord,
} from "../support-requests/acknowledgements.ts";
import {
  copyTextToClipboard,
  sendMedicalHelpRequest,
  sendSupportRequest,
  supportRequestUses,
  useSupportRequestRecords,
  type SupportRequestRecord,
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
 *
 * Below them, the Medical Help Request (issue #13): one tap opens one group
 * SMS to every Circle Member with her location attached by default, and
 * afterwards this section offers live location on WhatsApp with one member,
 * 112, and points to the hospitals listed further down Comfort Mode.
 */
export function SupportRequests(props: { chosenKinds: readonly SupportRequestKind[] }) {
  const members = useCircleMembers();
  const records = useSupportRequestRecords();
  const acknowledgements = useAcknowledgements();
  if (!members || !records || !acknowledgements) return null;
  return (
    <SupportRequestButtons
      chosenKinds={props.chosenKinds}
      members={members}
      uses={supportRequestUses(records)}
      records={records}
      acknowledgements={acknowledgements}
    />
  );
}

function SupportRequestButtons(props: {
  chosenKinds: readonly SupportRequestKind[];
  members: readonly CircleMember[];
  uses: ReadonlyMap<string, number>;
  records: readonly SupportRequestRecord[];
  acknowledgements: readonly AcknowledgementRecord[];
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
  const [resendForId, setResendForId] = useState<string | null>(null);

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

  // The same request again, to someone else (issue #12): through the same
  // send as above — her tap, her phone, a fresh record — never on its own.
  // An everyday kind only: a Medical Help Request already went to everyone,
  // so sending it to one person would not be a Medical Help Request.
  const sendToSomeoneElse = async (member: CircleMember, record: SupportRequestRecord) => {
    if (!isSupportRequestKind(record.kind)) return;
    await send(member, record.kind);
    setResendForId(null);
  };

  const recent = props.records.slice(0, 5);
  const anySent = recent.some(
    (record) => supportRequestStatus(props.acknowledgements, record.id).state === "sent",
  );

  const kindButton =
    "rounded-full border-2 border-berry-700 px-4 py-2 font-semibold text-berry-800 aria-pressed:bg-berry-700 aria-pressed:text-white";
  const memberButton =
    "flex items-center justify-between gap-3 rounded-2xl bg-white p-4 text-left shadow-sm disabled:opacity-60";
  const medicalButton =
    "rounded-2xl bg-berry-700 px-5 py-4 text-lg font-semibold text-white active:bg-berry-800 disabled:opacity-60";
  const locationSwitch =
    "self-start rounded-full border-2 border-berry-700 px-4 py-1 text-sm font-semibold text-berry-800 aria-checked:bg-berry-700 aria-checked:text-white";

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
            className={locationSwitch}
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
          <section aria-labelledby="medical-help" className="flex flex-col gap-3">
            <h3 id="medical-help" className="text-xl font-semibold">{t("comfort.medicalHelpHeading")}</h3>
            <p>{t("comfort.medicalHelpHint")}</p>
            <button
              type="button"
              role="switch"
              aria-checked={includeLocation}
              onClick={() => { setIncludeLocation(!includeLocation); }}
              className={locationSwitch}
            >
              {includeLocation ? "✓ " : ""}{t("comfort.medicalLocation")}
            </button>
            <button
              type="button"
              disabled={medicalSending}
              onClick={() => { void sendMedicalHelp(); }}
              className={medicalButton}
            >
              {t("circle.form.kinds.medical-help")}
            </button>
            {medicalSent && (
              <section aria-labelledby="medical-help-follow-up" className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
                <h3 id="medical-help-follow-up" className="text-xl font-semibold">{t("comfort.liveLocationHeading")}</h3>
                <p>{t("comfort.medicalHelpSent")}</p>
                <p>{t("comfort.liveLocationWhy")}</p>
                <div className="flex flex-col gap-2">
                  {props.members.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      aria-label={t("comfort.liveLocationWith", { name: member.name })}
                      onClick={() => { void shareLiveLocation(member); }}
                      className={memberButton}
                    >
                      <span className="font-semibold">{member.name}</span>
                      <span className="text-sm">{t("comfort.liveLocationHeading")}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => { dispatch.open("tel:112"); }}
                  className={medicalButton}
                >
                  {t("comfort.call112")}
                </button>
                <p>{t("comfort.medicalHospitalsBelow")}</p>
              </section>
            )}
          </section>
        </>
      )}
      {recent.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-lg font-semibold">{t("comfort.recentRequestsHeading")}</h3>
              <ul className="flex flex-col gap-2">
                {recent.map((record) => {
                  const status = supportRequestStatus(props.acknowledgements, record.id);
                  const others = props.members.filter(
                    (member) => !record.recipientMemberIds.includes(member.id),
                  );
                  return (
                    <li key={record.id} className="flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-sm">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold">{t(`circle.form.kinds.${record.kind}`)}</span>
                        <span className="text-sm">
                          {status.state === "on-it"
                            ? status.memberName
                              ? t("comfort.onItBy", { name: status.memberName })
                              : t("comfort.onIt")
                            : t("comfort.sent")}
                        </span>
                      </div>
                      {status.state === "sent" && isSupportRequestKind(record.kind) && (
                        <>
                          <button
                            type="button"
                            disabled={sending}
                            onClick={() => { setResendForId(resendForId === record.id ? null : record.id); }}
                            className="self-start font-semibold text-berry-800 underline disabled:opacity-60"
                          >
                            {t("comfort.sendToSomeoneElse")}
                          </button>
                          {resendForId === record.id &&
                            (others.length > 0 ? (
                              <div className="flex flex-col gap-2">
                                {others.map((member) => (
                                  <button
                                    key={member.id}
                                    type="button"
                                    aria-label={t("comfort.sendRequestTo", { name: member.name })}
                                    disabled={sending}
                                    onClick={() => { void sendToSomeoneElse(member, record); }}
                                    className={memberButton}
                                  >
                                    <span className="font-semibold">{member.name}</span>
                                    <span className="text-sm">{t(`circle.channels.${member.channel}`)}</span>
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <p className="text-sm">{t("comfort.noSomeoneElse")}</p>
                            ))}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
              {anySent && <p className="text-sm">{t("comfort.sentNote")}</p>}
            </div>
          )}
    </section>
  );
}
