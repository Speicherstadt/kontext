/**
 * Wiedervorlagen und Erinnerungen, deren Unterhaltung Stalwart vor dem Zeitpunkt mit einer anderen
 * zusammenlegt (#735): Die Mail bekommt eine neue Kennung, Kontext hat sich die alte gemerkt.
 */
import { expect, type Page, test } from "@playwright/test";
import { RESURFACED } from "../server/snooze/snooze";
import { assertSetOk } from "../src/jmap/client";
import {
  addMail,
  address,
  findMails,
  jmapAs,
  login,
  mailboxAccountId,
  mailboxWithRole,
  mailsWithSubject,
  removeMails,
  unique,
} from "./helpers";
import { mergeThread } from "./merged-thread";

type Stored = { emailId: string; until: string };

const storedIn = async (page: Page, accountId: string): Promise<Stored[]> => {
  const response = await page.request.get(
    `/api/snoozes?accountId=${encodeURIComponent(accountId)}`,
  );
  return ((await response.json()) as { snoozes: Stored[] }).snoozes;
};

const remember = async (
  page: Page,
  accountId: string,
  emailId: string,
  inMs: number,
  more = {},
) => {
  const until = new Date(Date.now() + inMs).toISOString();
  const data = { accountId, emailIds: [emailId], until, ...more };
  expect((await page.request.put("/api/snoozes", { data })).ok()).toBe(true);
};

/**
 * Zieht die Zeit eines Eintrags vor, erst nach dem Zusammenlegen, damit es nicht darauf wartet. Der
 * Eintrag bleibt der alte: unter der alten Kennung und mit dem Zeitpunkt, zu dem er entstand
 * (`put` in server/snooze/store.ts).
 */
const dueSoon = async (page: Page, mail: { accountId: string; emailId: string }, more = {}) => {
  const stored = (await storedIn(page, mail.accountId)).map(({ emailId }) => emailId);
  expect(stored).toContain(mail.emailId);
  await remember(page, mail.accountId, mail.emailId, 1500, more);
};

/** Die Mail selbst, ohne die anderen ihrer Unterhaltung („Re: …“). */
const itself = async (mailbox: string, subject: string) =>
  (await findMails("jonas", mailbox, [subject])).find((mail) => mail.subject === subject);

/** Legt eine Mail über die Oberfläche bis morgen zurück. */
const snooze = async (page: Page, mailbox: string, subject: string) => {
  await addMail("jonas", mailbox, subject);
  await page.getByRole("link", { name: "Alle Posteingänge" }).click();
  await page.getByRole("checkbox", { name: `„${subject}“ auswählen` }).click();
  await page.getByRole("button", { name: "Wiedervorlage", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Morgen 08:00/ }).click();
  await expect.poll(async () => (await itself(mailbox, subject))?.folder).toBe("snoozed");
  const { accountId, id } = (await itself(mailbox, subject))!;
  return { accountId, emailId: id, subject };
};

test.describe("Wiedervorlage, danach die Unterhaltung zusammengelegt", () => {
  test.setTimeout(60_000);

  test("kommt ohne offenes Kontext ungelesen zurück, eine andere bleibt", async ({ page }) => {
    const [subject, other] = [unique("Zusammengelegt zurück"), unique("Bleibt liegen")];
    await login(page);
    try {
      await snooze(page, "info", other);
      const mail = await snooze(page, "info", subject);
      await page.goto("about:blank");
      const merged = await mergeThread("jonas", mail, { role: "snoozed" });
      expect(merged).not.toBe(mail.emailId);
      expect((await itself("info", subject))?.folder).toBe("snoozed");
      await dueSoon(page, mail);
      await expect
        .poll(() => itself("info", subject), { timeout: 20_000 })
        .toMatchObject({ id: merged, folder: "inbox", keywords: [RESURFACED] });
      expect((await itself("info", other))?.folder).toBe("snoozed");
      const left = (await storedIn(page, mail.accountId)).map(({ emailId }) => emailId);
      expect(left).not.toContain(mail.emailId);
    } finally {
      await removeMails("jonas", "info", [subject, other]);
    }
  });

  test("die Liste zeigt die Zeit; neue Zeit und Zurückholen lassen keinen alten Eintrag", async ({
    page,
  }) => {
    const subject = unique("Zusammengelegt geändert");
    await login(page);
    try {
      const mail = await snooze(page, "jonas", subject);
      const merged = await mergeThread("jonas", mail, { role: "snoozed" });
      const stored = async () =>
        (await storedIn(page, mail.accountId)).filter(({ emailId }) =>
          [mail.emailId, merged].includes(emailId),
        );
      const [before] = await stored();
      expect(before?.emailId).toBe(mail.emailId);

      await page
        .getByRole("link", { name: /^Alle Wiedervorlagen|^Wiedervorlage/ })
        .first()
        .click();
      const row = page.getByRole("listitem").filter({ hasText: subject });
      await expect(row).toContainText(/Kommt .* 08:00 wieder/);
      await row.getByRole("link").first().click();
      await expect(page.getByText(/^Liegt auf Wiedervorlage – kommt .* wieder/)).toBeVisible();

      await page.keyboard.press("w");
      await page.getByRole("menuitem", { name: /^In einer Woche 08:00/ }).click();
      await expect.poll(async () => (await stored()).map((one) => one.emailId)).toEqual([merged]);
      expect(Date.parse((await stored())[0]!.until)).toBeGreaterThan(Date.parse(before!.until));

      await row.getByRole("link").first().click();
      await page.getByRole("button", { name: "Jetzt zurückholen" }).click();
      await expect.poll(async () => (await itself("jonas", subject))?.folder).toBe("inbox");
      await expect.poll(stored).toEqual([]);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });
});

test.describe("Erinnerung, danach die Unterhaltung zusammengelegt", () => {
  test.setTimeout(60_000);

  /** Eine Mail in „Gesendet“ mit „Erinnern, wenn keine Antwort kommt“ bis morgen. */
  const sentWithReminder = async (page: Page, subject: string) => {
    const client = jmapAs("jonas");
    const accountId = await mailboxAccountId("jonas", "jonas");
    const sent = await mailboxWithRole(client, accountId, "sent");
    const mail = {
      mailboxIds: { [sent]: true },
      keywords: { $seen: true },
      from: [{ email: address("jonas") }],
      to: [{ email: address("anna") }],
      subject,
      messageId: [`${Date.now()}.gesendet@weber-haustechnik.test`],
      bodyValues: { b: { value: "Passt der Termin?" } },
      textBody: [{ partId: "b", type: "text/plain" }],
    };
    const result = await client.call<{ created: { m: { id: string } } }>("Email/set", {
      accountId,
      create: { m: mail },
    });
    assertSetOk(result, "Email/set");
    const emailId = result.created.m.id;
    await remember(page, accountId, emailId, 86_400_000, { noReply: true });
    return { accountId, emailId, subject };
  };

  /** In wie vielen Ordnern die gesendete Mail liegt: erinnert auch im Posteingang. */
  const foldersOf = async (accountId: string, subject: string) => {
    const mails = await mailsWithSubject<{ mailboxIds: object }>(
      jmapAs("jonas"),
      accountId,
      [subject],
      ["mailboxIds"],
    );
    const sent = mails.find((mail) => mail.subject === subject)!;
    return Object.keys(sent.mailboxIds).length;
  };

  for (const { title, from, folders } of [
    { title: "erinnert ohne Antwort", from: address("jonas"), folders: 2 },
    { title: "zählt die Antwort, die es auslöste", from: "erika@example.test", folders: 1 },
  ])
    test(title, async ({ page }) => {
      const subject = unique("Zusammengelegt erinnert");
      await login(page);
      try {
        const mail = await sentWithReminder(page, subject);
        await page.goto("about:blank");
        await mergeThread("jonas", mail, { role: "sent", from });
        const isStored = async () =>
          (await storedIn(page, mail.accountId)).some(({ emailId }) => emailId === mail.emailId);
        expect(await isStored()).toBe(true);
        await dueSoon(page, mail, { noReply: true });
        await expect.poll(isStored, { timeout: 20_000 }).toBe(false);
        expect(await foldersOf(mail.accountId, subject)).toBe(folders);
      } finally {
        await removeMails("jonas", "jonas", [subject]);
      }
    });
});
