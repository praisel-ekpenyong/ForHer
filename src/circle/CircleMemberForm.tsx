import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useClock } from "../app/services.tsx";
import { canPickContacts, pickContact } from "./contacts.ts";
import { CHANNELS, type Channel } from "./links.ts";
import { saveCircleMember, type CircleMember } from "./circleMembers.ts";
import { CIRCLE_MEMBER_NAME_MAX, circleMemberNameFrom } from "./name.ts";
import { localFormat, nigerianMobile } from "./phone.ts";
import { MESSAGE_KINDS, WORDING_MAX, defaultWording, type Wording } from "./wording.ts";

const field = "rounded-xl border border-ink-700/40 bg-white px-3 py-2 text-lg";
const button = "rounded-2xl bg-berry-700 px-6 py-3 text-lg font-semibold text-white active:bg-berry-800";
const quietButton = "self-start rounded-full border-2 border-berry-700 px-4 py-1 font-semibold text-berry-800";

/** Only the kinds she actually wrote something for. */
function ownWording(typed: Wording): Wording {
  return Object.fromEntries(Object.entries(typed).filter(([, text]) => text.trim() !== ""));
}

/**
 * Adding or changing one Circle Member: name, number, channel, Circle
 * Heads-up (off unless she turns it on) and, if she wants, her own wording
 * for each kind of message to them.
 */
export function CircleMemberForm(props: { member?: CircleMember; onSaved: (id: string) => void }) {
  const { t } = useTranslation();
  const clock = useClock();
  const { member } = props;
  const [name, setName] = useState(member?.name ?? "");
  const [phone, setPhone] = useState(member ? localFormat(member.phone) : "");
  const [channel, setChannel] = useState<Channel>(member?.channel ?? "whatsapp");
  const [headsUp, setHeadsUp] = useState(member?.headsUp ?? false);
  const [wording, setWording] = useState<Wording>(member?.wording ?? {});
  const [nameInvalid, setNameInvalid] = useState(false);
  const [phoneInvalid, setPhoneInvalid] = useState(false);

  const chooseContact = async () => {
    const contact = await pickContact();
    if (!contact) return;
    setName(contact.name);
    setPhone(contact.phone);
  };

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const storedName = circleMemberNameFrom(name);
    const storedPhone = nigerianMobile(phone);
    setNameInvalid(storedName === null);
    setPhoneInvalid(storedPhone === null);
    if (storedName === null || storedPhone === null) return;
    const details = { name: storedName, phone: storedPhone, channel, headsUp, wording: ownWording(wording) };
    props.onSaved(await saveCircleMember(member?.id ?? null, details, clock.now()));
  };

  return (
    <form onSubmit={(event) => { void onSubmit(event); }} className="flex flex-col gap-4" noValidate>
      {canPickContacts() && (
        <button type="button" onClick={() => { void chooseContact(); }} className={quietButton}>
          {t("circle.form.fromContacts")}
        </button>
      )}
      <label className="flex flex-col gap-1">
        {t("circle.form.name")}
        <input
          name="name"
          value={name}
          onChange={(event) => { setName(event.currentTarget.value); }}
          maxLength={CIRCLE_MEMBER_NAME_MAX}
          autoComplete="off"
          aria-invalid={nameInvalid}
          className={field}
        />
      </label>
      {nameInvalid && <p role="alert">{t("circle.form.nameInvalid", { max: CIRCLE_MEMBER_NAME_MAX })}</p>}
      <label className="flex flex-col gap-1">
        {t("circle.form.phone")}
        <input
          name="phone"
          type="tel"
          value={phone}
          onChange={(event) => { setPhone(event.currentTarget.value); }}
          autoComplete="off"
          aria-invalid={phoneInvalid}
          className={field}
        />
      </label>
      {phoneInvalid && <p role="alert">{t("circle.form.phoneInvalid")}</p>}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2">{t("circle.form.channel")}</legend>
        {CHANNELS.map((option) => (
          <label key={option} className="flex items-center gap-3 text-lg">
            <input
              type="radio"
              name="channel"
              value={option}
              checked={channel === option}
              onChange={() => { setChannel(option); }}
              className="size-5 accent-berry-700"
            />
            {t(`circle.channels.${option}`)}
          </label>
        ))}
      </fieldset>

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={headsUp}
          onChange={(event) => { setHeadsUp(event.currentTarget.checked); }}
          className="mt-1 size-5 accent-berry-700"
          aria-label={t("circle.form.headsUpCheckbox")}
          aria-describedby="circle-heads-up-explanation"
        />
        <span id="circle-heads-up-explanation">{t("circle.form.headsUp")}</span>
      </label>

      <details className="flex flex-col gap-3 rounded-2xl bg-white p-4">
        <summary className="font-semibold">{t("circle.form.wording")}</summary>
        <p className="mt-2">{t("circle.form.wordingWhy")}</p>
        {MESSAGE_KINDS.map((kind) => (
          <label key={kind} className="mt-3 flex flex-col gap-1">
            {t(`circle.form.kinds.${kind}`)}
            <textarea
              value={wording[kind] ?? ""}
              placeholder={defaultWording(kind, circleMemberNameFrom(name))}
              onChange={(event) => {
                const text = event.currentTarget.value;
                setWording((current) => ({ ...current, [kind]: text }));
              }}
              rows={3}
              maxLength={WORDING_MAX}
              className={field}
            />
          </label>
        ))}
      </details>

      <button type="submit" className={button}>{t("circle.form.save")}</button>
    </form>
  );
}
