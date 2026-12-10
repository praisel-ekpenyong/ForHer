/**
 * The phone's contact picker (spec, story 48), where the browser has one
 * (Chrome on Android). She chooses one contact; ForHer sees only the name and
 * number of that contact, and only when she picks it.
 */
interface ContactPicker {
  select(properties: ("name" | "tel")[], options?: { multiple?: boolean }): Promise<{ name?: string[]; tel?: string[] }[]>;
}

export interface PickedContact {
  name: string;
  phone: string;
}

function picker(): ContactPicker | null {
  const contacts = (navigator as Navigator & { contacts?: ContactPicker }).contacts;
  return "ContactsManager" in window && contacts ? contacts : null;
}

export const canPickContacts = (): boolean => picker() !== null;

/** The contact she chose, or null if she closed the picker or it failed. */
export async function pickContact(): Promise<PickedContact | null> {
  try {
    const [contact] = (await picker()?.select(["name", "tel"], { multiple: false })) ?? [];
    if (!contact) return null;
    return { name: contact.name?.[0] ?? "", phone: contact.tel?.[0] ?? "" };
  } catch {
    return null;
  }
}
