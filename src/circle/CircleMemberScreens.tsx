import { Link, useNavigate, useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFeatures } from "../app/services.tsx";
import { FREE_CIRCLE_MEMBERS, canAddCircleMember } from "../plus/features.ts";
import { CircleMemberForm } from "./CircleMemberForm.tsx";
import { useCircleMembers } from "./circleMembers.ts";
import { CircleScreen } from "./SupportCircle.tsx";

const quietLink = "text-center font-semibold text-berry-800 underline";

function BackToCircle() {
  const { t } = useTranslation();
  return <Link to="/circle" className={quietLink}>{t("circle.form.back")}</Link>;
}

/** After saving, she sees her Support Circle. */
function useGoToCircle(): () => void {
  const navigate = useNavigate();
  return () => { void navigate({ to: "/circle" }); };
}

/**
 * The form for adding someone, unless a free Support Circle is already full
 * (ADR-0004). Shows nothing while her Support Circle loads.
 */
function IfRoomForOneMore(props: { children: ReactNode; whenFull: ReactNode }) {
  const { t } = useTranslation();
  const features = useFeatures();
  const members = useCircleMembers();
  if (!members) return null;
  if (canAddCircleMember(members.length, features)) return props.children;
  return (
    <>
      <p>{t("circle.atLimit", { count: FREE_CIRCLE_MEMBERS })}</p>
      {props.whenFull}
    </>
  );
}

/** Adding someone to her Support Circle. */
export function AddCircleMember() {
  const { t } = useTranslation();
  const goToCircle = useGoToCircle();

  return (
    <CircleScreen title={t("circle.form.addTitle")}>
      <IfRoomForOneMore whenFull={null}>
        <CircleMemberForm onSaved={goToCircle} />
      </IfRoomForOneMore>
      <BackToCircle />
    </CircleScreen>
  );
}

export function ChangeCircleMember() {
  const { t } = useTranslation();
  const goToCircle = useGoToCircle();
  const { memberId } = useParams({ from: "/protected/circle/$memberId" });
  const members = useCircleMembers();
  const member = members?.find((candidate) => candidate.id === memberId);

  if (!member) {
    return (
      <CircleScreen title={t("circle.title")}>
        {members && <p>{t("circle.form.notFound")}</p>}
        <BackToCircle />
      </CircleScreen>
    );
  }
  return (
    <CircleScreen title={t("circle.form.changeTitle", { name: member.name })}>
      {/* Keyed so a sync that changes them mid-edit doesn't mix two versions. */}
      <CircleMemberForm key={member.updatedAt} member={member} onSaved={goToCircle} />
      <BackToCircle />
    </CircleScreen>
  );
}

/** Onboarding's optional last step (#10): one person she'd call on a bad day. */
export function FirstCircleMember() {
  const { t } = useTranslation();
  const goToCircle = useGoToCircle();

  return (
    <CircleScreen title={t("circle.welcome.title")}>
      <h2 className="text-2xl font-semibold">{t("circle.welcome.heading")}</h2>
      <p>{t("circle.welcome.why")}</p>
      {/* She may have added people on this phone before creating her account. */}
      <IfRoomForOneMore whenFull={<BackToCircle />}>
        <CircleMemberForm onSaved={goToCircle} />
      </IfRoomForOneMore>
      <Link to="/" className={quietLink}>{t("circle.welcome.skip")}</Link>
    </CircleScreen>
  );
}
