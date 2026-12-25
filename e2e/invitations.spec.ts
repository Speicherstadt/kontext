import { type Browser, expect, type Page, test } from "@playwright/test";
import { teamsInvitationHtml, teamsJoinLink } from "../dev/seed-teams";
import { berlinDay } from "./berlin";
import {
  addAttendees,
  address,
  jmapAs,
  login,
  mailboxWithRole,
  mailsWithSubject,
  personalAccountId,
  unique,
} from "./helpers";

// Einladungen gehen nur für kommende Termine raus; die Tests planen für morgen, `berlinDay(1)`.

const CUSTOMER = "markus.hoffmann@hoffmann-bau.test";
const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

type Part = { partId?: string; type: string; subParts?: Part[] };
type Sent = { subject: string; to: string; html: string; calendar: string };

const partsOf = (part: Part): Part[] => [part, ...(part.subParts ?? []).flatMap(partsOf)];

/**
 * The mails in the Sent folder of a user's mailbox (their own or a shared one like info@) whose
 * subject has the text, with HTML and iCalendar.
 */
const sentMails = async (user: string, text: string, mailbox = user): Promise<Sent[]> => {
  const client = jmapAs(user);
  const session = await client.getSession();
  const accountId = Object.entries(session.accounts).find(
    ([, account]) => account.name === address(mailbox),
  )![0];
  const sent = await mailboxWithRole(client, accountId, "sent");
  const list = await mailsWithSubject<{
    to: { email: string }[];
    bodyStructure: Part;
    bodyValues: Record<string, { value: string }>;
  }>(client, accountId, [text], ["to", "bodyStructure", "bodyValues"], {
    inMailbox: sent,
    get: { fetchAllBodyValues: true },
  });
  return list.map((mail) => {
    const parts = partsOf(mail.bodyStructure);
    const value = (type: string) =>
      mail.bodyValues[parts.find((part) => part.type === type)?.partId ?? ""]?.value ?? "";
    return {
      subject: mail.subject,
      to: mail.to[0]?.email ?? "",
      html: value("text/html"),
      calendar: value("text/calendar"),
    };
  });
};

/** The invitation to someone, once it is in the Sent folder of Jonas's mailbox (or info@'s). */
const sentTo = async (subject: string, to: string, mailbox = "jonas"): Promise<Sent> => {
  let found: Sent | undefined;
  await expect
    .poll(
      async () => {
        found = (await sentMails("jonas", subject, mailbox)).find(
          (mail) => mail.subject === subject && mail.to === to,
        );
        return Boolean(found);
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  return found!;
};

/** The answer page for "Ja", "Nein" or "Vielleicht", as the link in the mail has it. */
const answerLink = (mail: Sent, answer: "accepted" | "declined" | "tentative") => {
  const link = mail.html.match(new RegExp(`href="([^"]*/rsvp\\?t=[^"]*r=${answer})"`))?.[1];
  if (!link) throw new Error("Kein Antwort-Link in der Einladung");
  return link.replace(/&amp;/g, "&");
};

/** A browser of someone outside: no Kontext session. */
const outsider = async (browser: Browser, phone = false) =>
  (
    await browser.newContext({
      locale: "de-DE",
      timezoneId: "Europe/Berlin",
      ...(phone ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true } : {}),
    })
  ).newPage();

/** `calendarOf`: the mailbox whose calendar it goes into; the own default one when left out. */
const createWithAttendees = async (
  page: Page,
  title: string,
  attendees: string,
  calendarOf?: string,
) => {
  await page.goto(`/calendar?date=${berlinDay(1)}&event=new&start=${berlinDay(1)}T14:00`);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Titel").fill(title);
  if (calendarOf) {
    const calendar = dialog.getByLabel("Kalender", { exact: true });
    await calendar.click();
    await page
      .getByRole("option")
      .filter({ hasText: address(calendarOf) })
      .first()
      .click();
  }
  await dialog.getByLabel("Ort").fill("Hauptstraße 41, Ettlingen");
  await addAttendees(dialog, attendees);
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("status")).toHaveText("Einladungen werden verschickt");
};

test.describe("Einladungen", () => {
  test("Kontext lädt ein, Kunde sagt per Klick zu, Absage geht an alle", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const title = unique("Abnahme Heizung");
    await login(page);
    await createWithAttendees(page, title, `${address("anna")}, ${CUSTOMER}`);

    // Both get Kontext's mail in Jonas's name, with the calendar part for their programs.
    const toCustomer = await sentTo(`Einladung: ${title}`, CUSTOMER);
    expect(toCustomer.html).toContain("Jonas Weber lädt Sie ein");
    expect(toCustomer.calendar).toContain("METHOD:REQUEST");
    expect(toCustomer.calendar.replace(/\r?\n /g, "")).toContain(
      `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${CUSTOMER}`,
    );
    await sentTo(`Einladung: ${title}`, address("anna"));

    // Anna reads it in Kontext, and Stalwart put the event into her calendar from it.
    const anna = await outsider(browser);
    await login(anna, "anna");
    await expect
      .poll(
        async () => {
          await anna.goto("/mail");
          return anna
            .getByText(`Einladung: ${title}`)
            .first()
            .waitFor({ timeout: 2_000 })
            .then(() => true)
            .catch(() => false);
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    await anna.getByText(`Einladung: ${title}`).first().click();
    const body = anna.frameLocator("iframe[title='Inhalt der Mail']");
    await expect(body.getByText("Jonas Weber lädt Sie ein")).toBeVisible();
    await expect(body.getByRole("link", { name: "Ja", exact: true })).toBeVisible();
    await expect(body.getByRole("link", { name: "Vielleicht" })).toBeVisible();
    await anna.goto(`/calendar?date=${berlinDay(1)}`);
    await expect(anna.locator(`[data-day="${berlinDay(1)}"]`).getByText(title)).toBeVisible();

    // The customer clicks "Ja": no account, the answer goes into Jonas's event.
    const customer = await outsider(browser);
    await customer.goto(answerLink(toCustomer, "accepted"));
    await expect(customer.getByRole("status")).toHaveText("Sie haben zugesagt.");
    await expect(customer.getByRole("heading", { name: title })).toBeVisible();
    await expect(customer.getByText("Einladung von Jonas Weber")).toBeVisible();
    await expect
      .poll(
        async () => {
          await page.goto(`/calendar?date=${berlinDay(1)}`);
          await page
            .locator(`[data-day="${berlinDay(1)}"]`)
            .getByText(title)
            .click();
          const text = (await page.getByRole("list", { name: "Teilnehmer" }).textContent()) ?? "";
          await page.keyboard.press("Escape");
          return text;
        },
        { timeout: 20_000 },
      )
      .toMatch(new RegExp(`${CUSTOMER.replace(/\./g, "\\.")}\\s*zugesagt`));

    // Jonas calls it off: a CANCEL to both.
    await page
      .locator(`[data-day="${berlinDay(1)}"]`)
      .getByText(title)
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Termin löschen", exact: true })
      .click();
    const cancel = await sentTo(`Abgesagt: ${title}`, CUSTOMER);
    expect(cancel.html).toContain("Jonas Weber hat den Termin abgesagt");
    expect(cancel.html).not.toContain("/rsvp?");
    expect(cancel.calendar).toContain("METHOD:CANCEL");
    expect(cancel.calendar).toContain("STATUS:CANCELLED");
    await sentTo(`Abgesagt: ${title}`, address("anna"));

    // The answer page knows the event is gone.
    await customer.goto(answerLink(toCustomer, "declined"));
    await expect(customer.getByRole("alert")).toHaveText("Diesen Termin gibt es nicht mehr.");
  });

  test("Geänderter Termin: neue Einladung mit höherer SEQUENCE, Ausgeladene bekommen CANCEL", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const title = unique("Wartung Therme");
    await login(page);
    await createWithAttendees(page, title, `${CUSTOMER}, ${address("max")}`);
    const first = await sentTo(`Einladung: ${title}`, CUSTOMER);
    expect(first.calendar).toContain("SEQUENCE:0");

    await page
      .locator(`[data-day="${berlinDay(1)}"]`)
      .getByText(title)
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Bearbeiten" }).click();
    await dialog.getByLabel("Ort").fill("Baustelle Weingarten");
    await dialog.getByRole("button", { name: `${address("max")} entfernen` }).click();
    await dialog.getByRole("button", { name: "Speichern" }).click();

    const changed = await sentTo(`Geändert: ${title}`, CUSTOMER);
    expect(changed.html).toContain("Jonas Weber hat den Termin geändert");
    expect(changed.html).toContain("Baustelle Weingarten");
    expect(changed.calendar).toContain("SEQUENCE:1");
    const removed = await sentTo(`Abgesagt: ${title}`, address("max"));
    expect(removed.calendar).toContain("METHOD:CANCEL");
    expect(removed.calendar.replace(/\r?\n /g, "")).not.toContain(`mailto:${CUSTOMER}`);
  });

  test("aus dem Kalender von info@ lädt info@ ein, die Antwort geht an info@", async ({
    page,
    browser,
  }) => {
    await invitesAsInfo(page, browser, false);
  });
});

/** The customer's answer, as the event in info@'s calendar has it. */
const answerInInfo = async (title: string) => {
  const client = jmapAs("jonas");
  const session = await client.getSession();
  const accountId = Object.entries(session.accounts).find(
    ([, account]) => account.name === address("info"),
  )![0];
  const { list } = await client.call<{
    list: { title?: string; participants?: Record<string, Record<string, unknown>> }[];
  }>("CalendarEvent/get", { accountId, properties: ["title", "participants"] }, CALENDARS);
  const event = list.find((candidate) => candidate.title === title);
  return Object.values(event?.participants ?? {}).find(
    (participant) => participant.calendarAddress === `mailto:${CUSTOMER}`,
  )?.participationStatus;
};

/** Jonas invites a customer from info@'s calendar: info@ sends it, organizes it, gets the answer. */
const invitesAsInfo = async (page: Page, browser: Browser, phone: boolean) => {
  test.setTimeout(90_000);
  const title = unique("Angebot Wärmepumpe");
  await login(page);
  await createWithAttendees(page, title, CUSTOMER, "info");

  const mail = await sentTo(`Einladung: ${title}`, CUSTOMER, "info");
  expect(mail.calendar.replace(/\r?\n /g, "")).toMatch(
    new RegExp(`ORGANIZER[^:\\r\\n]*:mailto:${address("info").replace(/\./g, "\\.")}`),
  );
  expect(mail.calendar).not.toContain(`mailto:${address("jonas")}`);

  const customer = await outsider(browser, phone);
  await customer.goto(answerLink(mail, "accepted"));
  await expect(customer.getByRole("status")).toHaveText("Sie haben zugesagt.");
  await expect.poll(() => answerInInfo(title), { timeout: 20_000 }).toBe("accepted");
};

test.describe("Einladungen am Handy @phone", () => {
  test("Antwort auf der Seite der Einladung, dann geändert", async ({ page, browser }) => {
    test.setTimeout(90_000);
    const title = unique("Beratung Bad");
    await login(page);
    await createWithAttendees(page, title, CUSTOMER);
    const mail = await sentTo(`Einladung: ${title}`, CUSTOMER);

    const customer = await outsider(browser, true);
    await customer.goto(answerLink(mail, "declined"));
    await expect(customer.getByRole("status")).toHaveText("Sie haben abgesagt.");
    await expect(customer.getByText("Hauptstraße 41, Ettlingen")).toBeVisible();
    await customer.getByRole("button", { name: "Vielleicht" }).click();
    await expect(customer.getByRole("status")).toHaveText(
      "Sie haben mit „Vielleicht“ geantwortet.",
    );
    await expect(customer.getByRole("button", { name: "Vielleicht" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await customer.goto("/rsvp?t=kaputt&r=accepted");
    await expect(customer.getByRole("alert")).toHaveText(
      "Dieser Link ist ungültig oder abgelaufen.",
    );
  });

  test("aus dem Kalender von info@ lädt info@ ein", async ({ page, browser }) => {
    await invitesAsInfo(page, browser, true);
  });

  // Notizen in HTML (eine Teams-Einladung aus Outlook) zeigt die Seite wie die Termindetails (#575).
  test("Notizen in HTML auf der Seite der Einladung", async ({ page, browser }) => {
    test.setTimeout(90_000);
    const title = unique("Abstimmung Lüftung");
    await login(page);
    await createWithAttendees(page, title, CUSTOMER);
    const mail = await sentTo(`Einladung: ${title}`, CUSTOMER);
    // Dazu ein Link, der eine Teams-Adresse zeigt, aber woanders hinführt.
    await setNotesInHtml(
      title,
      `${teamsInvitationHtml}<p><a href="https://login.evil.example/teams">${teamsJoinLink}</a></p>`,
    );

    const customer = await outsider(browser, true);
    await customer.goto(answerLink(mail, "accepted"));
    await expect(customer.getByRole("status")).toHaveText("Sie haben zugesagt.");
    const notes = customer.frameLocator("iframe[title='Notizen']");
    await expect(notes.getByRole("link", { name: "Besprechung jetzt beitreten" })).toHaveAttribute(
      "href",
      teamsJoinLink,
    );
    await expect(customer.locator("main")).not.toContainText("<div");
    // Der Link steht am Ende der langen Einladung, die eingeklappt ist (#583).
    await customer.getByRole("button", { name: "Mehr anzeigen" }).click();
    // Die Seite ohne Anmeldung fragt vor dem Öffnen wie die Mail.
    await notes.getByRole("link", { name: teamsJoinLink }).click();
    const ask = customer.getByRole("dialog", { name: "Link öffnen?" });
    await expect(ask).toContainText("login.evil.example");
    await ask.getByRole("button", { name: "Abbrechen" }).click();
    await expect(ask).toBeHidden();
  });
});

/** Puts notes in HTML into Jonas's event, as Outlook would write them. */
const setNotesInHtml = async (title: string, html: string) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{ list: { id: string; title?: string }[] }>(
    "CalendarEvent/get",
    { accountId, properties: ["title"] },
    CALENDARS,
  );
  const id = list.find((event) => event.title === title)!.id;
  await client.call(
    "CalendarEvent/set",
    {
      accountId,
      sendSchedulingMessages: false,
      update: { [id]: { description: html, descriptionContentType: "text/html" } },
    },
    CALENDARS,
  );
};
