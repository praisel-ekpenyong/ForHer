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
import { MemberInitial } from "../comfort/SupportRequests.tsx";
import { ArrowLeftIcon, CircleIcon, MessageIcon, PlusIcon } from "../ui/icons.tsx";
import { Screen, topLink } from "../ui/Screen.tsx";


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
    <CircleScreen
      title={t("circle.title")}
      intro={t("circle.intro")}
      back={<Link to="/" className={topLink}><ArrowLeftIcon className="size-[1.125rem]" />{t("account.backHome")}</Link>}
    >
      {members?.length === 0 && (
        <div className="panel flex items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full border border-line text-ink-soft">
            <CircleIcon className="size-6" />
          </span>
          <p className="text-muted">{t("circle.empty")}</p>
        </div>
      )}
      {members && members.length > 0 && (
        <ul className="flex flex-col gap-3">
          {members.map((member) => <CircleMemberCard key={member.id} member={member} />)}
        </ul>
      )}
      {members && (canAddCircleMember(members.length, features) ? (
        <Link to="/circle/add" className="btn btn-primary btn-block">
          <PlusIcon />
          {t("circle.add")}
        </Link>
      ) : (
        <p className="text-center text-muted">{t("circle.atLimit", { count: FREE_CIRCLE_MEMBERS })}</p>
      ))}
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
    <li className="panel flex flex-col gap-4">
      <div className="flex items-center gap-3.5">
        <MemberInitial name={member.name} />
        <div className="min-w-0">
          <h2 className="h-sub truncate">{member.name}</h2>
          <p className="tabular text-[0.9375rem] text-muted">{t(`circle.channels.${member.channel}`)} · {localFormat(member.phone)}</p>
        </div>
      </div>
      {confirming ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius-control)] bg-crimson-50 p-4">
          <p className="font-medium text-crimson-700">{t("circle.confirmRemove", { name: member.name })}</p>
          <div className="flex flex-wrap gap-2">
            {/* Silent: removing someone never sends them anything. */}
            <button type="button" onClick={() => { void removeCircleMember(member.id, clock.now()); }} className="btn-small border-crimson-600 text-crimson-700">
              {t("circle.yesRemove")}
            </button>
            <button type="button" onClick={() => { setConfirming(false); }} className="btn-small">
              {t("circle.keep")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <button type="button" onClick={() => { void sendInvite(); }} className="btn btn-secondary btn-block min-h-12">
              <MessageIcon />
              {t("circle.sendInvite")}
            </button>
            <p className="text-center text-sm text-muted">{t("circle.inviteWhy")}</p>
          </div>
          <div className="flex gap-2 border-t border-line pt-3">
            <Link to="/circle/$memberId" params={{ memberId: member.id }} className="btn-small">{t("circle.change")}</Link>
            <button type="button" onClick={() => { setConfirming(true); }} className="btn-small">{t("circle.remove")}</button>
          </div>
        </>
      )}
    </li>
  );
}

export function CircleScreen(props: { title: string; intro?: ReactNode; back?: ReactNode; children: ReactNode }) {
  return (
    <Screen title={props.title} intro={props.intro} back={props.back}>
      {props.children}
    </Screen>
  );
}
