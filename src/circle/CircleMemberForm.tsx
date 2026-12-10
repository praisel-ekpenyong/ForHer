import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useClock } from "../app/services.tsx";
import { canPickContacts, pickContact } from "./contacts.ts";
import { CHANNELS, type Channel } from "./links.ts";
import { saveCircleMember, type CircleMember } from "./circleMembers.ts";
import { CIRCLE_MEMBER_NAME_MAX, circleMemberNameFrom } from "./name.ts";
import { localFormat, nigerianMobile } from "./phone.ts";
import { MESSAGE_KINDS, WORDING_MAX, defaultWording, type Wording } from "./wording.ts";
import { ChevronRightIcon, PersonIcon } from "../ui/icons.tsx";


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
    <form onSubmit={(event) => { void onSubmit(event); }} className="flex flex-col gap-5" noValidate>
      {canPickContacts() && (
        <button type="button" onClick={() => { void chooseContact(); }} className="btn btn-secondary btn-block">
          <PersonIcon />
          {t("circle.form.fromContacts")}
        </button>
      )}
      <label className="field-label">
        {t("circle.form.name")}
        <input
          name="name"
          value={name}
          onChange={(event) => { setName(event.currentTarget.value); }}
          maxLength={CIRCLE_MEMBER_NAME_MAX}
          autoComplete="off"
          aria-invalid={nameInvalid}
          className="field"
        />
      </label>
      {nameInvalid && <p role="alert" className="note-error">{t("circle.form.nameInvalid", { max: CIRCLE_MEMBER_NAME_MAX })}</p>}
      <label className="field-label">
        {t("circle.form.phone")}
        <input
          name="phone"
          type="tel"
          value={phone}
          onChange={(event) => { setPhone(event.currentTarget.value); }}
          autoComplete="off"
          aria-invalid={phoneInvalid}
          className="field tabular"
        />
      </label>
      {phoneInvalid && <p role="alert" className="note-error">{t("circle.form.phoneInvalid")}</p>}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">{t("circle.form.channel")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {CHANNELS.map((option) => (
            <label
              key={option}
              className="flex min-h-[3.25rem] cursor-pointer items-center gap-3 rounded-[var(--radius-control)] border-[1.5px] border-line-strong bg-surface px-4 font-medium transition-colors has-[:checked]:border-ink has-[:checked]:bg-canvas"
            >
              <input
                type="radio"
                name="channel"
                value={option}
                checked={channel === option}
                onChange={() => { setChannel(option); }}
                className="size-5"
              />
              {t(`circle.channels.${option}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="panel check-row gap-3.5">
        <input
          type="checkbox"
          checked={headsUp}
          onChange={(event) => { setHeadsUp(event.currentTarget.checked); }}
          aria-label={t("circle.form.headsUpCheckbox")}
          aria-describedby="circle-heads-up-explanation"
        />
        <span id="circle-heads-up-explanation" className="text-[0.9375rem]">{t("circle.form.headsUp")}</span>
      </label>

      <details className="panel group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
          {t("circle.form.wording")}
          <ChevronRightIcon className="size-5 shrink-0 text-ink-soft transition-transform group-open:rotate-90" />
        </summary>
        <p className="mt-2 text-[0.9375rem] text-muted">{t("circle.form.wordingWhy")}</p>
        <div className="mt-4 flex flex-col gap-4">
          {MESSAGE_KINDS.map((kind) => (
            <label key={kind} className="field-label">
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
                className="field"
              />
            </label>
          ))}
        </div>
      </details>

      <button type="submit" className="btn btn-primary btn-block">{t("circle.form.save")}</button>
    </form>
  );
}
