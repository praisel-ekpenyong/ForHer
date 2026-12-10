import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useClock, useDispatch } from "../app/services.tsx";
import { backendConfigured } from "../backend/backend.ts";
import { useCircleMembers, type CircleMember } from "../circle/circleMembers.ts";
import { supabaseSupportRequestRegistrar } from "../sync/supabaseSupportRequestServer.ts";
import { supportRequestStatus, useAcknowledgements } from "./acknowledgements.ts";
import { isSupportRequestKind } from "./composer.ts";
import { MemberInitial } from "../comfort/SupportRequests.tsx";
import { CheckIcon, MessageIcon } from "../ui/icons.tsx";
import { sendSupportRequest, useSupportRequestRecords, type SupportRequestRecord } from "./supportRequests.ts";

/**
 * Her recent Support Requests and whether each is Sent or On it (issue #12).
 *
 * This list used to render inside Comfort Mode, but Comfort Mode bypasses
 * App Lock and must show nothing from her history (GLOSSARY: Comfort Mode,
 * App Lock). It lives on Home instead, which App Lock gates like the rest
 * of her history (#61). Sending still happens from Comfort Mode, unchanged;
 * from here she can only re-send a request that is still marked Sent to
 * someone else, through the same send path, never on its own.
 */
export function RecentRequests() {
  const { t } = useTranslation();
  const clock = useClock();
  const dispatch = useDispatch();
  const members = useCircleMembers();
  const records = useSupportRequestRecords();
  const acknowledgements = useAcknowledgements();
  const [sending, setSending] = useState(false);
  const [resendForId, setResendForId] = useState<string | null>(null);
  if (!members || !records || !acknowledgements) return null;

  const recent = records.slice(0, 5);
  if (recent.length === 0) return null;
  const anySent = recent.some(
    (record) => supportRequestStatus(acknowledgements, record.id).state === "sent",
  );

  const memberButton =
    "flex min-h-[3.75rem] w-full items-center gap-3 rounded-[var(--radius-control)] border-[1.5px] border-line-strong px-3 py-2 text-left transition-colors hover:border-ink disabled:opacity-60";

  // The same request again, to someone else (issue #12): her tap, her
  // phone, a fresh record — never on its own. An everyday kind only: a
  // Medical Help Request already went to everyone. No location is
  // attached from here; that choice belongs to the Comfort Mode send.
  const sendToSomeoneElse = async (circleMember: CircleMember, record: SupportRequestRecord) => {
    if (sending || !isSupportRequestKind(record.kind)) return;
    setSending(true);
    try {
      await sendSupportRequest(
        { kind: record.kind, recipients: [circleMember], attachLocation: false, position: null, online: navigator.onLine },
        {
          dispatch,
          registrar: backendConfigured ? supabaseSupportRequestRegistrar : null,
          now: clock.now(),
          origin: window.location.origin,
        },
      );
      setResendForId(null);
    } catch {
      // The request is kept on this phone either way; if opening her
      // messages app failed there is nothing more Home can do now.
    } finally {
      setSending(false);
    }
  };

  return (
    <section aria-labelledby="recent-requests-heading" className="flex flex-col gap-3">
      <h2 id="recent-requests-heading" className="h-section">
        {t("home.requests.heading")}
      </h2>
      <ul className="panel flex flex-col divide-y divide-line py-1">
        {recent.map((record) => {
          const status = supportRequestStatus(acknowledgements, record.id);
          const others = members.filter(
            (circleMember) => !record.recipientMemberIds.includes(circleMember.id),
          );
          return (
            <li key={record.id} className="flex flex-col gap-2 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold">{t(`circle.form.kinds.${record.kind}`)}</span>
                {/* Stamped onto the request: Sent until someone says On it. */}
                <span
                  className={[
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold",
                    status.state === "on-it" ? "bg-sage-50 text-sage-700" : "bg-canvas text-ink-soft",
                  ].join(" ")}
                >
                  {status.state === "on-it" ? <CheckIcon className="size-4 shrink-0" /> : <MessageIcon className="size-4 shrink-0" />}
                  {status.state === "on-it"
                    ? status.memberName
                      ? t("home.requests.onItBy", { name: status.memberName })
                      : t("home.requests.onIt")
                    : t("home.requests.sent")}
                </span>
              </div>
              {status.state === "sent" && isSupportRequestKind(record.kind) && (
                <>
                  <button
                    type="button"
                    disabled={sending}
                    aria-expanded={resendForId === record.id}
                    onClick={() => { setResendForId(resendForId === record.id ? null : record.id); }}
                    className="link-quiet self-start text-[0.9375rem]"
                  >
                    {t("home.requests.sendToSomeoneElse")}
                  </button>
                  {resendForId === record.id &&
                    (others.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        {others.map((circleMember) => (
                          <button
                            key={circleMember.id}
                            type="button"
                            aria-label={t("home.requests.sendRequestTo", { name: circleMember.name })}
                            disabled={sending}
                            onClick={() => { void sendToSomeoneElse(circleMember, record); }}
                            className={memberButton}
                          >
                            <MemberInitial name={circleMember.name} />
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span className="truncate font-semibold">{circleMember.name}</span>
                              <span className="text-sm text-muted">{t(`circle.channels.${circleMember.channel}`)}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted">{t("home.requests.noSomeoneElse")}</p>
                    ))}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {anySent && <p className="text-sm text-muted">{t("home.requests.sentNote")}</p>}
    </section>
  );
}
