import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { circleMemberCard as card } from "./support/circle.ts";

// Support Circle (#10): she adds, changes and removes Circle Members, and can
// send each one a Circle Invite from her own phone. Removing someone is silent.

interface NewCircleMember {
  name: string;
  phone: string;
  channel: "WhatsApp" | "SMS";
}

async function addCircleMember(page: Page, member: NewCircleMember) {
  await page.getByRole("link", { name: "Add someone" }).click();
  await page.getByLabel("Name").fill(member.name);
  await page.getByLabel("Phone number").fill(member.phone);
  await page.getByRole("radio", { name: member.channel }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(card(page, member.name)).toBeVisible();
}

const MUM: NewCircleMember = { name: "Mum", phone: "0803 123 4567", channel: "SMS" };
const ADA: NewCircleMember = { name: "Ada", phone: "+234 703 765 4321", channel: "WhatsApp" };

test("she adds a Circle Member from the home screen, and they are still there next time", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Support Circle" }).click();
  await expect(page.getByRole("heading", { name: "Support Circle", level: 1 })).toBeVisible();
  await expect(page.getByText("No one in your Support Circle yet.")).toBeVisible();

  await addCircleMember(page, ADA);
  await page.reload();

  await expect(card(page, "Ada")).toContainText("WhatsApp");
  await expect(card(page, "Ada")).toContainText("0703 765 4321");
});

test("a number that isn't a Nigerian mobile number is refused, and nothing is saved", async ({ page }) => {
  await page.goto("/circle");
  await page.getByRole("link", { name: "Add someone" }).click();
  await page.getByLabel("Name").fill("Aunty");
  await page.getByLabel("Phone number").fill("0603 123 4567");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page.getByRole("alert")).toHaveText("That isn't a Nigerian mobile number. Check it and try again.");
  await page.goto("/circle");
  await expect(page.getByText("No one in your Support Circle yet.")).toBeVisible();
});

test("she changes a Circle Member's name, number and channel", async ({ page }) => {
  await page.goto("/circle");
  await addCircleMember(page, MUM);

  await card(page, "Mum").getByRole("link", { name: "Change" }).click();
  await expect(page.getByLabel("Phone number")).toHaveValue("0803 123 4567");
  await page.getByLabel("Name").fill("Mummy");
  await page.getByLabel("Phone number").fill("0909 000 1111");
  await page.getByRole("radio", { name: "WhatsApp" }).check();
  await page.getByRole("button", { name: "Save" }).click();
  // Shown once saved: reloading sooner can lose the change.
  await expect(card(page, "Mummy")).toBeVisible();
  await page.reload();

  await expect(card(page, "Mum")).toHaveCount(0);
  await expect(card(page, "Mummy")).toContainText("WhatsApp");
  await expect(card(page, "Mummy")).toContainText("0909 000 1111");
});

test("removing a Circle Member is silent: nothing is sent to them", async ({ page, seams }) => {
  await page.goto("/circle");
  await addCircleMember(page, MUM);
  await addCircleMember(page, ADA);

  await card(page, "Mum").getByRole("button", { name: "Remove" }).click();
  await expect(card(page, "Mum")).toContainText("We won't tell them.");
  await card(page, "Mum").getByRole("button", { name: "Yes, remove" }).click();
  // Gone once saved: reloading sooner can lose the removal.
  await expect(card(page, "Mum")).toHaveCount(0);
  await page.reload();

  await expect(card(page, "Mum")).toHaveCount(0);
  await expect(card(page, "Ada")).toBeVisible();
  expect(await seams.openedLinks()).toEqual([]);
});

test("she can change her mind about removing someone", async ({ page }) => {
  await page.goto("/circle");
  await addCircleMember(page, MUM);

  await card(page, "Mum").getByRole("button", { name: "Remove" }).click();
  await card(page, "Mum").getByRole("button", { name: "Keep" }).click();
  await page.reload();

  await expect(card(page, "Mum")).toBeVisible();
});

test("a free Support Circle holds three Circle Members", async ({ page, seams }) => {
  await seams.lockPlus();
  await page.goto("/circle");
  await addCircleMember(page, MUM);
  await addCircleMember(page, ADA);
  await addCircleMember(page, { name: "Bisi", phone: "0812 222 3333", channel: "SMS" });

  await expect(page.getByRole("link", { name: "Add someone" })).toHaveCount(0);
  await expect(page.getByText("A free Support Circle holds up to 3 people.")).toBeVisible();

  await page.goto("/circle/add");
  await expect(page.getByText("A free Support Circle holds up to 3 people.")).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveCount(0);
});

test("with more than three Circle Members and Plus locked, the limit message does not say she has three", async ({ page, seams }) => {
  await page.goto("/circle");
  await addCircleMember(page, MUM);
  await addCircleMember(page, ADA);
  await addCircleMember(page, { name: "Bisi", phone: "0812 222 3333", channel: "SMS" });
  await addCircleMember(page, { name: "Chi", phone: "0901 444 5555", channel: "WhatsApp" });
  await addCircleMember(page, { name: "Funmi", phone: "0705 666 7777", channel: "SMS" });

  // As after the pilot: Plus is locked, but her five Circle Members stay.
  await seams.lockPlus();
  await page.goto("/circle");

  await expect(page.getByRole("listitem")).toHaveCount(5);
  await expect(page.getByRole("link", { name: "Add someone" })).toHaveCount(0);
  await expect(page.getByText("A free Support Circle holds up to 3 people.")).toBeVisible();
  await expect(page.getByText("Your Support Circle has 3 people")).toHaveCount(0);

  await page.goto("/circle/add");
  await expect(page.getByText("A free Support Circle holds up to 3 people.")).toBeVisible();
  await expect(page.getByText("Your Support Circle has 3 people")).toHaveCount(0);
  await expect(page.getByLabel("Name")).toHaveCount(0);
});

test("during the pilot, with Plus unlocked, she can add more than three", async ({ page }) => {
  await page.goto("/circle");
  await addCircleMember(page, MUM);
  await addCircleMember(page, ADA);
  await addCircleMember(page, { name: "Bisi", phone: "0812 222 3333", channel: "SMS" });
  await addCircleMember(page, { name: "Chi", phone: "0901 444 5555", channel: "WhatsApp" });

  await expect(page.getByRole("listitem")).toHaveCount(4);
});

test("a Circle Invite opens WhatsApp or SMS to the right number with the invite ready", async ({ page, seams }) => {
  await page.goto("/circle");
  await addCircleMember(page, ADA);
  await addCircleMember(page, MUM);

  await card(page, "Ada").getByRole("button", { name: "Send Circle Invite" }).click();
  await card(page, "Mum").getByRole("button", { name: "Send Circle Invite" }).click();

  expect(await seams.openedLinks()).toEqual([
    "https://wa.me/2347037654321?text=" +
      encodeURIComponent("Hi Ada, I've added you as someone I can call on when I'm not feeling well. If I ever send you a short message asking for help, that's why."),
    "sms:+2348031234567?body=" +
      encodeURIComponent("Hi Mum, I've added you as someone I can call on when I'm not feeling well. If I ever send you a short message asking for help, that's why."),
  ]);
});

test("her own wording for one Circle Member is used for them only", async ({ page, seams }) => {
  await page.goto("/circle");
  await addCircleMember(page, ADA);
  await addCircleMember(page, MUM);

  await card(page, "Mum").getByRole("link", { name: "Change" }).click();
  await page.getByText("Change the wording").click();
  const invite = page.getByLabel("Circle Invite");
  await expect(invite).toHaveAttribute("placeholder", /^Hi Mum, I've added you/);
  await invite.fill("Mummy, I don put you for my list of people wey I fit call when body no good.");
  await page.getByLabel("Call me").fill("Mummy, abeg call me.");
  await page.getByRole("button", { name: "Save" }).click();

  await card(page, "Mum").getByRole("button", { name: "Send Circle Invite" }).click();
  await card(page, "Ada").getByRole("button", { name: "Send Circle Invite" }).click();

  const [toMum, toAda] = await seams.openedLinks();
  expect(toMum).toBe("sms:+2348031234567?body=" + encodeURIComponent("Mummy, I don put you for my list of people wey I fit call when body no good."));
  expect(toAda).toContain(encodeURIComponent("Hi Ada, I've added you"));

  await card(page, "Mum").getByRole("link", { name: "Change" }).click();
  await page.getByText("Change the wording").click();
  await expect(page.getByLabel("Call me")).toHaveValue("Mummy, abeg call me.");
  await expect(page.getByLabel("Check on me")).toHaveValue("");
});

test("Circle Heads-up is off unless she turns it on", async ({ page }) => {
  await page.goto("/circle");
  await page.getByRole("link", { name: "Add someone" }).click();
  await expect(page.getByLabel(/Circle Heads-up/)).not.toBeChecked();
  await page.getByLabel("Name").fill("Ada");
  await page.getByLabel("Phone number").fill("0703 765 4321");
  await page.getByLabel(/Circle Heads-up/).check();
  await page.getByRole("button", { name: "Save" }).click();

  await card(page, "Ada").getByRole("link", { name: "Change" }).click();
  await expect(page.getByLabel(/Circle Heads-up/)).toBeChecked();
});

test("on a phone with a contact picker, she picks someone from her contacts", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "ContactsManager", { value: {} });
    Object.defineProperty(navigator, "contacts", {
      value: { select: () => Promise.resolve([{ name: ["Ngozi Okafor"], tel: ["+234 805 111 2222"] }]) },
    });
  });
  await page.goto("/circle/add");

  await page.getByRole("button", { name: "Choose from contacts" }).click();

  await expect(page.getByLabel("Name")).toHaveValue("Ngozi Okafor");
  await expect(page.getByLabel("Phone number")).toHaveValue("+234 805 111 2222");
});

test("without a contact picker, she types the details", async ({ page }) => {
  await page.goto("/circle/add");

  await expect(page.getByLabel("Name")).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose from contacts" })).toHaveCount(0);
});
