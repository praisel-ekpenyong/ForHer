import { expect, type Page } from "@playwright/test";

/** One Circle Member's card on the Support Circle screen, by their name. */
export const circleMemberCard = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });

/** Adds a Circle Member from the Support Circle screen, as she does. */
export async function addCircleMember(
  page: Page,
  member: { name: string; phone: string; channel: "WhatsApp" | "SMS"; headsUp?: boolean },
) {
  await page.getByRole("link", { name: "Add someone" }).click();
  await page.getByLabel("Name").fill(member.name);
  await page.getByLabel("Phone number").fill(member.phone);
  await page.getByRole("radio", { name: member.channel }).check();
  if (member.headsUp) await page.getByLabel("Circle Heads-up before your period", { exact: true }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(circleMemberCard(page, member.name)).toBeVisible();
}
