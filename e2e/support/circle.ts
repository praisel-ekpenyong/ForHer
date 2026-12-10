import type { Page } from "@playwright/test";

/** One Circle Member's card on the Support Circle screen, by their name. */
export const circleMemberCard = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });
