import { afterEach, describe, expect, it, vi } from "vitest";
import { pickContact } from "./contacts.ts";

/** Stubs the phone's contact picker to return one contact with these numbers. */
function fakePickedContact(tel: string[]): void {
  vi.stubGlobal("window", { ContactsManager: {} });
  vi.stubGlobal("navigator", {
    contacts: {
      select: () => Promise.resolve([{ name: ["Ada"], tel }]),
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("pickContact", () => {
  it("uses the first Nigerian mobile when an earlier number is not one", async () => {
    fakePickedContact(["+44 7700 900123", "09 123 4567", "0803 123 4567", "0901 234 5678"]);

    expect(await pickContact()).toEqual({ name: "Ada", phone: "0803 123 4567" });
  });

  it("uses the first number when none is a Nigerian mobile", async () => {
    fakePickedContact(["+44 7700 900123", "09 123 4567"]);

    expect(await pickContact()).toEqual({ name: "Ada", phone: "+44 7700 900123" });
  });
});
