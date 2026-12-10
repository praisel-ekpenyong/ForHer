import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useFeatures } from "../app/services.tsx";
import { FREE_CIRCLE_MEMBERS, canAddCircleMember } from "../plus/features.ts";
import { MemberForm } from "./MemberForm.tsx";
import { useMembers } from "./members.ts";
import { CircleScreen } from "./SupportCircle.tsx";

const quietLink = "text-center font-semibold text-berry-800 underline";

/** Adding someone to her Support Circle, unless a free Support Circle is full. */
export function AddMember() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const features = useFeatures();
  const members = useMembers();
  const back = <Link to="/circle" className={quietLink}>{t("circle.form.back")}</Link>;

  if (!members) return <CircleScreen title={t("circle.form.addTitle")}>{back}</CircleScreen>;
  if (!canAddCircleMember(members.length, features)) {
    return (
      <CircleScreen title={t("circle.form.addTitle")}>
        <p>{t("circle.atLimit", { count: FREE_CIRCLE_MEMBERS })}</p>
        {back}
      </CircleScreen>
    );
  }
  return (
    <CircleScreen title={t("circle.form.addTitle")}>
      <MemberForm onSaved={() => { void navigate({ to: "/circle" }); }} />
      {back}
    </CircleScreen>
  );
}

export function ChangeMember() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { memberId } = useParams({ from: "/circle/$memberId" });
  const members = useMembers();
  const member = members?.find((candidate) => candidate.id === memberId);
  const back = <Link to="/circle" className={quietLink}>{t("circle.form.back")}</Link>;

  if (!members) return <CircleScreen title={t("circle.title")}>{back}</CircleScreen>;
  if (!member) {
    return (
      <CircleScreen title={t("circle.title")}>
        <p>{t("circle.form.notFound")}</p>
        {back}
      </CircleScreen>
    );
  }
  return (
    <CircleScreen title={t("circle.form.changeTitle", { name: member.name })}>
      {/* Keyed so a sync that changes them mid-edit doesn't mix two versions. */}
      <MemberForm key={member.updatedAt} member={member} onSaved={() => { void navigate({ to: "/circle" }); }} />
      {back}
    </CircleScreen>
  );
}

/** Onboarding's optional last step (#10): one person she'd call on a bad day. */
export function FirstCircleMember() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <CircleScreen title={t("circle.welcome.title")}>
      <h2 className="text-2xl font-semibold">{t("circle.welcome.heading")}</h2>
      <p>{t("circle.welcome.why")}</p>
      <MemberForm onSaved={() => { void navigate({ to: "/circle" }); }} />
      <Link to="/" className={quietLink}>{t("circle.welcome.skip")}</Link>
    </CircleScreen>
  );
}
