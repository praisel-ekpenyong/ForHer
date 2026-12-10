import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useClock, useDispatch, useFeatures } from "../app/services.tsx";
import { recordEvent } from "../events/events.ts";
import { FREE_CIRCLE_MEMBERS, canAddCircleMember } from "../plus/features.ts";
import { messageLink } from "./links.ts";
import { removeCircleMember, useCircleMembers, type CircleMember } from "./circleMembers.ts";
import { localFormat } from "./phone.ts";
import { messageText } from "./wording.ts";

const quietButton = "rounded-full border-2 border-berry-700 px-4 py-1 font-semibold text-berry-800";

/**
 * Her Support Circle (#10): the people she can call on. Saved on this phone
 * first, and synced when she is signed in. Nothing here sends anything until
 * she taps Send Circle Invite.
 */
export function SupportCircle() {
  const { t } = useTranslation();
  const features = useFeatures();
  const members = useCircleMembers();

  return (
    <CircleScreen title={t("circle.title")}>
      <p>{t("circle.intro")}</p>
      {members?.length === 0 && <p>{t("circle.empty")}</p>}
      {members && members.length > 0 && (
        <ul className="flex flex-col gap-3">
          {members.map((member) => <CircleMemberCard key={member.id} member={member} />)}
        </ul>
      )}
      {members && (canAddCircleMember(members.length, features) ? (
        <Link to="/circle/add" className="rounded-2xl bg-berry-700 px-6 py-3 text-center text-lg font-semibold text-white">
          {t("circle.add")}
        </Link>
      ) : (
        <p>{t("circle.atLimit", { count: FREE_CIRCLE_MEMBERS })}</p>
      ))}
      <Link to="/" className="text-center font-semibold text-berry-800 underline">{t("account.backHome")}</Link>
    </CircleScreen>
  );
}

function CircleMemberCard(props: { member: CircleMember }) {
  const { t } = useTranslation();
  const clock = useClock();
  const dispatch = useDispatch();
  const [confirming, setConfirming] = useState(false);
  const { member } = props;

  const sendInvite = async () => {
    // Pilot event (issue #20), queued before the invite leaves: best-effort
    // (recordEvent never throws), so the invite always goes out.
    await recordEvent("circle-invite-sent", clock.now());
    dispatch.open(messageLink(member, messageText("circle-invite", member)));
  };

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-white p-4">
      <div>
        <h2 className="text-xl font-semibold">{member.name}</h2>
        <p>{t(`circle.channels.${member.channel}`)} · {localFormat(member.phone)}</p>
      </div>
      {confirming ? (
        <div className="flex flex-col gap-2">
          <p>{t("circle.confirmRemove", { name: member.name })}</p>
          <div className="flex gap-3">
            {/* Silent: removing someone never sends them anything. */}
            <button type="button" onClick={() => { void removeCircleMember(member.id, clock.now()); }} className={quietButton}>
              {t("circle.yesRemove")}
            </button>
            <button type="button" onClick={() => { setConfirming(false); }} className={quietButton}>
              {t("circle.keep")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <button type="button" onClick={() => { void sendInvite(); }} className={`${quietButton} self-start`}>{t("circle.sendInvite")}</button>
            <p className="text-sm">{t("circle.inviteWhy")}</p>
          </div>
          <div className="flex gap-3">
            <Link to="/circle/$memberId" params={{ memberId: member.id }} className={quietButton}>{t("circle.change")}</Link>
            <button type="button" onClick={() => { setConfirming(true); }} className={quietButton}>{t("circle.remove")}</button>
          </div>
        </>
      )}
    </li>
  );
}

export function CircleScreen(props: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight text-berry-800">{props.title}</h1>
      {props.children}
    </main>
  );
}
