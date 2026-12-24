import { expect, type Page, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { fillDemo } from "./demo-data";
import { addAttendees, discardWritten, login, mailboxAccountId } from "./helpers";
import { pairBox } from "./paired-box";
import { giveKey } from "./pgp-key";
import { mailShown, phoneContext, shot } from "./screenshot-tools";
import { en, enMatch } from "./ui-text";

/**
 * The start page (docs/index.md) shows a desktop picture per feature; on phones it shows these
 * instead, each the phone's view of the same thing. Run with `bun run screenshots`.
 *
 * After screenshots.spec.ts (Playwright runs the files in alphabetical order, one worker): the
 * demo's tasks made here would otherwise show up in the desktop pictures of the inbox.
 */

const inbox = (page: Page) => page.getByRole("list", { name: en("mail_inbox") });
const composer = (page: Page) => page.getByRole("form", { name: en("mail_compose") });

const sharedMailbox = async (page: Page) => {
  await page.goto(`/mail/${await mailboxAccountId("jonas", "info")}/inbox`);
  await inbox(page).getByText("Anfrage Wärmepumpe Neubau").click();
  await mailShown(page);
  await shot(page, "phone-shared-mailbox");
};

const reply = async (page: Page) => {
  await page.goto("/mail");
  await inbox(page).getByText("Angebot Wartungsvertrag 2027").click();
  await mailShown(page);
  await page.getByRole("link", { name: enMatch("mail_reply_to", { name: "Petra" }) }).click();
  await expect(composer(page).getByLabel(en("mail_subject"), { exact: true })).toHaveValue(/Re:/);
  await shot(page, "phone-compose");
  // No draft left behind for the pictures after this one; unchanged, it goes without a question.
  await composer(page)
    .getByRole("button", { name: en("mail_discard"), exact: true })
    .click();
};

const availability = async (page: Page) => {
  await page.goto(`/calendar?date=${berlinDay()}&event=new&start=${berlinDay()}T14:00`);
  const meeting = page.getByRole("dialog");
  await meeting.getByLabel(en("calendar_event_title")).fill("Abnahme Badsanierung Hoffmann");
  await addAttendees(meeting, "anna@weber-haustechnik.test, sandra@weber-haustechnik.test");
  const planning = meeting.getByRole("region", { name: en("availability_title") });
  await expect(planning).toBeVisible();
  // Below the fields on the phone's narrow dialog: scrolled to, so the picture shows it.
  await planning.scrollIntoViewIfNeeded();
  await shot(page, "phone-availability");
};

const contact = async (page: Page) => {
  await page.goto("/contacts");
  await page.getByRole("link", { name: /Markus Hoffmann/ }).click();
  await expect(page.getByText("Re: Badsanierung Obergeschoss")).toBeVisible();
  await shot(page, "phone-contacts");
};

/** As a list: the board's columns are 82 % of the phone wide, so it would show one at a time. */
const tasks = async (page: Page) => {
  const { infoBoard } = await fillDemo();
  await page.goto(`/tasks?board=${encodeURIComponent(infoBoard)}&mode=list`);
  await expect(page.getByText("Angebot Wärmepumpe Lang erstellen")).toBeVisible();
  await shot(page, "phone-tasks");
};

/** "Send confidentially" needs the sender's own key; on a phone it is in "More actions". */
const confidential = async (page: Page) => {
  await giveKey(page, "jonas");
  await page.goto("/mail");
  await page
    .getByRole("link", { name: en("mail_compose") })
    .first()
    .click();
  const form = composer(page);
  await form
    .getByRole("combobox", { name: en("mail_to"), exact: true })
    .fill("markus.hoffmann@example.test");
  await page.keyboard.press(",");
  await form.getByLabel(en("mail_subject"), { exact: true }).fill("Ihre Rechnung Badsanierung");
  await form
    .getByRole("textbox", { name: en("mail_body_placeholder") })
    .fill("Guten Tag Herr Hoffmann,\n\nanbei Ihre Rechnung über die Badsanierung.");
  await form.getByRole("button", { name: en("mail_more"), exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: en("pgp_send_toggle") }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await form.getByRole("button", { name: en("secure_choose_link") }).click();
  // Escape gives the focus back to "More actions", whose hint shows on keyboard focus.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(form.getByRole("status").filter({ hasText: en("secure_note_link") })).toBeVisible();
  // No hint over the picture (docs/development.md: hints are role "tooltip").
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await shot(page, "phone-confidential");
  // No draft left behind for the pictures after this one.
  await discardWritten(page);
};

const employees = async (page: Page) => {
  await page.goto("/settings?section=employees");
  await expect(page.getByRole("main").getByText("Anna Weber")).toBeVisible();
  await shot(page, "phone-employees");
};

/** Last: the call's card stays over whatever is open until the call ends. */
const incomingCall = async (page: Page) => {
  // A control port of its own: 28098 is the desktop picture's box (screenshots.spec.ts).
  const box = await pairBox(page, 28094);
  try {
    await expect(page.getByRole("region", { name: en("phone_box") })).toContainText(
      `· ${en("phone_box_online")} · ${en("phone_box_registered")}`,
    );
    // The app knows the line before the box rings (as in e2e/contact-calls.spec.ts).
    const phone = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/phone" && response.ok(),
    );
    // Over the calendar: the inbox has the other pictures' mails in it by now.
    await page.goto(`/calendar?date=${berlinDay()}`);
    await phone;
    // Petra Keller calls: the card shows her contact, company, last mail and next appointment.
    const call = await box.ring("07223 81234");
    await expect(
      page.getByRole("dialog", { name: en("phone_incoming", { name: "Petra Keller" }) }),
    ).toContainText("Keller Elektro GmbH");
    await shot(page, "phone-incoming-call");
    await box.hangup(call);
  } finally {
    box.stop();
  }
};

test.describe("Screenshots @screenshots", () => {
  test("Startseite am Handy", async ({ browser }) => {
    // Eight pictures, a box to pair and the demo's tasks: more than the usual 30 seconds.
    test.setTimeout(150_000);
    const context = await phoneContext(browser);
    const page = await context.newPage();
    await login(page);
    for (const picture of [
      sharedMailbox,
      reply,
      availability,
      contact,
      tasks,
      confidential,
      employees,
      incomingCall,
    ]) {
      await test.step(picture.name, () => picture(page));
    }
    await context.close();
  });
});
