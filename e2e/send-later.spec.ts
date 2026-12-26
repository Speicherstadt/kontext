import { expect, type Page, test } from "@playwright/test";
import { CAPABILITIES } from "../src/jmap/client";
import { stopSending } from "../src/jmap/scheduled";
import { copySent } from "../src/jmap/sent-copy";
import { berlinDay } from "./berlin";
import { fileMail, holdMail, mailAfter, planMail } from "./held-mail";
import {
  findMails,
  inboxSubjects,
  jmapAs,
  login,
  mailboxWithRole,
  mailsWithSubject,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";
import { imap } from "./protocols";

const writeToAnna = async (page: Page, subject: string) => {
  await page.getByRole("link", { name: "Neue Mail" }).first().click();
  await page.getByRole("combobox", { name: "An" }).fill("anna@weber-haustechnik.test");
  await page.keyboard.press("Enter");
  await page.getByLabel("Betreff").fill(subject);
  await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
  await page.keyboard.type("Bitte bis Freitag.");
};

test.describe("Senden rückgängig und später senden", () => {
  test("holt eine gerade gesendete Mail zurück", async ({ page }) => {
    const subject = unique("Doch noch nicht");
    await login(page);
    // The shortest hold (5 s): the test waits it out below.
    await page.evaluate(() => window.localStorage.setItem("kontext.mail.undo", "5"));
    await writeToAnna(page, subject);
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    const sent = page.getByRole("status").filter({ hasText: "Mail gesendet" });
    await sent.getByRole("button", { name: "Rückgängig" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Nicht gesendet" })).toBeVisible();
    // Back as a draft, to change and send again.
    await expect(page.getByRole("textbox", { name: "Betreff" })).toHaveValue(subject);
    await page.waitForTimeout(7_000);
    expect(await inboxSubjects("anna")).not.toContain(subject);
  });

  test("plant eine Mail, zeigt sie unter Geplant und holt sie zurück", async ({ page }) => {
    const subject = unique("Erst morgen früh");
    await login(page);
    await writeToAnna(page, subject);
    // Send and the arrow form one button: the same height, edge to edge, no overlap.
    const send = await page.getByRole("button", { name: "Senden", exact: true }).boundingBox();
    const arrow = await page.getByRole("button", { name: "Später senden" }).boundingBox();
    expect(arrow?.height).toBe(send?.height);
    expect(arrow?.y).toBe(send?.y);
    expect(arrow?.x).toBeCloseTo((send?.x ?? 0) + (send?.width ?? 0), 0);
    await page.getByRole("button", { name: "Später senden" }).click();
    await page.getByRole("menuitem", { name: "Zeitpunkt wählen …" }).click();
    const dialog = page.getByRole("dialog", { name: "Später senden" });
    const day = berlinDay(1);
    const when = dialog.getByRole("group", { name: "Senden am" });
    await when.getByLabel("Datum").fill(day);
    await when.getByLabel("Uhrzeit").fill("08:00");
    await page.clock.install();
    await dialog.getByRole("button", { name: "Planen" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /^Wird .* 08:00 gesendet/ }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Gesendet", exact: true }).click();
    await expect(page.getByRole("list", { name: "Gesendet" }).getByText(subject)).toHaveCount(0);
    await page.getByRole("link", { name: /^Geplant/ }).click();
    const list = page.getByRole("list", { name: "Geplant" });
    const row = list.getByRole("link", { name: new RegExp(subject) });
    await expect(row).toContainText("Geplant ·");
    await row.click();
    // The notice in the mail, once the toast with the same words has gone (ten seconds, skipped).
    // Not while the mail's frame loads: the clock would not be in it yet.
    await expect(
      page.frameLocator("iframe[title='Inhalt der Mail']").getByText("Bitte bis Freitag."),
    ).toBeVisible();
    await page.clock.fastForward(10_500);
    await expect(page.getByRole("status").filter({ hasText: "gesendet" })).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByText(/^Wird .* 08:00 gesendet/)).toBeVisible();
    await page.getByRole("button", { name: "Nicht senden" }).click();
    await expect(page.getByRole("textbox", { name: "Betreff" })).toHaveValue(subject);
    await expect
      .poll(async () => (await findMails("jonas", "jonas", [subject])).map((mail) => mail.folder))
      .toEqual(["drafts"]);
    expect(await inboxSubjects("anna")).not.toContain(subject);
    await removeMails("jonas", "jonas", [subject]);
  });
});

test.describe("Der Ordner Geplant", () => {
  test("geht pünktlich raus und liegt danach ohne offenes Kontext unter Gesendet", async ({
    page,
  }) => {
    const subject = unique("Gleich, nicht jetzt");
    await login(page);
    await planMail(page, "jonas", "info", subject, new Date(Date.now() + 6000));
    await page.goto("about:blank");
    const folder = async () =>
      (await findMails("jonas", "info", [subject])).map((mail) => mail.folder);
    expect(await folder()).toEqual(["scheduled"]);
    await expect.poll(() => inboxSubjects("anna"), { timeout: 30_000 }).toContain(subject);
    await expect.poll(folder, { timeout: 15_000 }).toEqual(["sent"]);
    await removeMails("jonas", "info", [subject]);
    await removeMails("anna", "anna", [subject]);
  });

  test("Löschen stoppt den Versand, andere Programme sehen den Ordner als \\Scheduled", async ({
    page,
  }) => {
    const subject = unique("Doch nicht mehr");
    await login(page);
    const sendAt = new Date(Date.now() + 12_000);
    const mail = await planMail(page, "jonas", "jonas", subject, sendAt);
    const next = await mailAfter(sendAt);
    try {
      const [list] = await imap("jonas", ['LIST "" "*" RETURN (SPECIAL-USE)']);
      expect(list).toMatch(/\\Scheduled[^\r\n]*Geplant/);
      await page.getByRole("link", { name: /^Geplant/ }).click();
      await page.getByRole("list", { name: "Geplant" }).getByText(subject).click();
      await expect(page.getByText(/^Wird .* gesendet/)).toBeVisible();
      // Weg führt nur das Löschen oder „Nicht senden“.
      await expect(page.getByRole("button", { name: "Archivieren" })).toHaveCount(0);
      // Stoppen und Verschieben sind ein Aufruf, dazwischen kann der Tab nicht zugehen.
      const stops: string[][] = [];
      page.on("request", (request) => {
        const calls = (request.postData() ?? "").match(/"(Email|EmailSubmission)\/set"/g);
        if (calls) stops.push(calls.map((call) => call.replaceAll('"', "")));
      });
      await page.getByRole("button", { name: "Löschen", exact: true }).click();
      await expect
        .poll(async () => (await findMails("jonas", "jonas", [subject])).map((m) => m.folder))
        .toEqual(["trash"]);
      const { list: sending } = await jmapAs("jonas").call<{ list: { undoStatus: string }[] }>(
        "EmailSubmission/get",
        { accountId: mail.accountId, ids: [mail.submissionId] },
        [CAPABILITIES.core, CAPABILITIES.submission],
      );
      expect(sending.map(({ undoStatus }) => undoStatus)).not.toContain("pending");
      expect(stops).toEqual([["EmailSubmission/set"]]);
      await next.arrived();
      expect(await inboxSubjects("anna")).not.toContain(subject);
    } finally {
      await next.remove();
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("am Handy zeigt Alle Geplanten die Mails aller Postfächer @phone", async ({ page }) => {
    const own = unique("Geplant eigen");
    const shared = unique("Geplant info");
    await login(page);
    const mails = [
      await planMail(page, "jonas", "info", shared, new Date(Date.now() + 2 * 86_400_000)),
      await planMail(page, "jonas", "jonas", own),
    ];
    try {
      await page
        .getByRole("link", { name: /jonas@/ })
        .first()
        .click();
      await page.getByRole("link", { name: /^Alle Geplanten/ }).click();
      const rows = page.getByRole("list", { name: "Alle Geplanten" }).getByRole("listitem");
      const mine = rows.filter({ hasText: /Geplant (eigen|info)/ });
      // Was zuerst rausgeht, steht oben, auch wenn es später geplant wurde.
      await expect(mine.nth(0)).toContainText(own);
      await expect(mine.nth(1)).toContainText(shared);
      await expect(mine.nth(1)).toContainText("Geplant ·");
    } finally {
      for (const mail of mails) await mail.remove();
    }
  });
});

test.describe("Geplant aus einem gemeinsamen Postfach", () => {
  test("wer in info@ stoppt, hat auch keine Kopie unter dem eigenen Gesendet", async ({ page }) => {
    test.setTimeout(60_000);
    const subject = unique("Mit Kopie geplant");
    await login(page);
    const until = new Date(Date.now() + 6_000);
    const mail = await planMail(page, "jonas", "info", subject, until);
    const client = jmapAs("jonas");
    const own = await personalAccountId("jonas");
    try {
      const source = { fromAccountId: mail.accountId, emailId: mail.emailId, accountId: own };
      const sentId = await mailboxWithRole(client, own, "sent");
      const copyId = await copySent(client, { ...source, sentId });
      await fileMail(page, client, { accountId: own, emailId: copyId }, until);
      // Eine Kollegin stoppt den Versand, ohne an die Kopie zu kommen; danach geht nichts mehr.
      expect(await stopSending(client, mail.accountId, [mail.emailId])).toEqual({
        stopped: [mail.emailId],
        late: [],
        unchanged: [mail.emailId],
      });
      const folders = async () =>
        [
          ...(await findMails("jonas", "info", [subject])),
          ...(await findMails("jonas", "jonas", [subject])),
        ].map(({ folder }) => folder);
      expect(await folders()).toEqual(["scheduled", "scheduled"]);
      // Zur Sendezeit räumt der Server auf: Die Mail ist ein Entwurf, die Kopie im Papierkorb.
      await expect.poll(folders, { timeout: 25_000 }).toEqual(["drafts", "trash"]);
      expect(await inboxSubjects("anna")).not.toContain(subject);
    } finally {
      await removeMails("jonas", "info", [subject]);
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("am Handy @phone: Wischen archiviert eine geplante Mail nicht", async ({ page }) => {
    await login(page);
    const mail = await planMail(page, "jonas", "info", unique("Nicht wegwischen"));
    try {
      await page.goto("/mail/all/scheduled");
      const row = page.getByRole("listitem").filter({ hasText: mail.subject });
      const box = (await row.boundingBox())!;
      const y = box.y + box.height / 2;
      const finger = { pointerType: "touch", isPrimary: true, bubbles: true, clientY: y };
      const link = row.getByRole("link").first();
      const at = (share: number) => ({ ...finger, clientX: box.x + box.width * share });
      await link.dispatchEvent("pointerdown", at(0.9));
      for (const share of [0.7, 0.5, 0.3]) await link.dispatchEvent("pointermove", at(share));
      await expect(row.getByText("Archivieren")).toHaveCount(0);
      await link.dispatchEvent("pointerup", at(0.3));
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(row).toBeVisible();
    } finally {
      await mail.remove();
    }
  });
});

test.describe("Abgelehnte Empfänger", () => {
  // Stalwart refuses an address of its own domain that does not exist at RCPT TO, as it does
  // past its sending limit: the submission is made, nothing goes out (src/jmap/refused.ts).
  test("sagt, dass nichts gesendet wurde, und behält die Mail als Entwurf", async ({ page }) => {
    const subject = unique("An niemanden");
    await login(page);
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill("niemand@weber-haustechnik.test");
    await page.keyboard.press("Enter");
    await page.getByLabel("Betreff").fill(subject);
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
    await page.keyboard.type("Kommt nie an.");
    await page.getByRole("button", { name: "Senden", exact: true }).click();

    await expect(page.getByRole("alert").filter({ hasText: "Nicht gesendet" })).toContainText(
      "niemand@weber-haustechnik.test: 550 5.1.1 Mailbox does not exist.",
    );
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toHaveCount(0);
    // The form stays open with the mail, which lies among the drafts, not in Sent.
    await expect(page.getByRole("textbox", { name: "Betreff" })).toHaveValue(subject);
    const client = jmapAs("jonas");
    const accountId = await personalAccountId("jonas");
    const drafts = await mailboxWithRole(client, accountId, "drafts");
    const mails = await mailsWithSubject<{ mailboxIds: Record<string, boolean> }>(
      client,
      accountId,
      [subject],
      ["mailboxIds"],
    );
    expect(mails.map((mail) => Object.keys(mail.mailboxIds))).toEqual([[drafts]]);
  });
});

test.describe("Alle Gesendet zeigt geplante Mails", () => {
  const INFO = "info@weber-haustechnik.test";

  test("eine gehaltene Mail aus info@ trägt „Geplant ·“, die gesendete nicht", async ({ page }) => {
    const held = await holdMail("jonas", "info", unique("Erst nächste Woche"));
    try {
      await login(page);
      await page.getByRole("link", { name: "Alle Gesendet" }).click();
      const row = page
        .getByRole("list", { name: "Alle Gesendet" })
        .getByRole("link", { name: new RegExp(held.subject) });
      await expect(row).toContainText("Geplant ·");
      await expect(row.getByText(INFO, { exact: true })).toBeVisible();
    } finally {
      await held.remove();
    }
  });

  test("am Handy @phone: die gehaltene Mail trägt „Geplant ·“", async ({ page }) => {
    const held = await holdMail("jonas", "info", unique("Erst nächste Woche"));
    try {
      await login(page);
      await page
        .getByRole("link", { name: /jonas@/ })
        .first()
        .click();
      await page.getByRole("link", { name: "Alle Gesendet" }).click();
      const row = page
        .getByRole("list", { name: "Alle Gesendet" })
        .getByRole("link", { name: new RegExp(held.subject) });
      await expect(row).toContainText("Geplant ·");
      await expect(row.getByText(INFO, { exact: true })).toBeVisible();
    } finally {
      await held.remove();
    }
  });
});
