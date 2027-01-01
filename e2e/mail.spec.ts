import { expect, type Page, type Request, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import {
  addAttendees,
  addMail,
  address,
  attachedMails,
  discardWritten,
  formatWith,
  inboxMails,
  inboxSubjects,
  jmapAs,
  login,
  loginAt,
  mailsWithSubject,
  personalAccountId,
  unique,
} from "./helpers";
import { copySeedMail } from "./own-mails";
import { deliverMail } from "./protocols";
import { mailboxNav, oldestFirst, openInquiry, openMailbox, startNewFolder } from "./sidebar";

/** The seed's offer with a PDF, copied for the tests that open it (own-mails.ts). */
const OFFER = "angebot-wartung@keller-elektro.test";

/** Takes test mails out of a user's account again, so they don't push the seed's down the list. */
const removeMails = async (user: string, subjects: string[]) => {
  const client = jmapAs(user);
  const accountId = await personalAccountId(user);
  const ids = (await mailsWithSubject(client, accountId, subjects, [])).map((mail) => mail.id);
  if (ids.length) await client.call("Email/set", { accountId, destroy: ids });
};

test.describe("Anmeldung", () => {
  test("lehnt ein falsches Passwort ab", async ({ page }) => {
    await page.goto("/mail");
    await expect(page).toHaveURL(/\/login/);
    await page.getByLabel("E-Mail-Adresse").fill(address("jonas"));
    await page.getByLabel("Passwort").fill("falsch-falsch-falsch");
    await page.getByRole("button", { name: "Anmelden", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText("E-Mail-Adresse oder Passwort stimmt nicht.");
  });

  test("bleibt nach dem Neuladen angemeldet, ohne Passwort im Browser", async ({
    page,
    context,
  }) => {
    await login(page);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Posteingang" })).toBeVisible();
    const cookies = await context.cookies();
    expect(cookies.find((cookie) => cookie.name.includes("session_token"))?.httpOnly).toBe(true);
    const stored = await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    );
    expect(stored).not.toContain("kaffee");
  });

  test("meldet an und ab", async ({ page }) => {
    await login(page);
    await expect(page.getByRole("heading", { name: "Posteingang" })).toBeVisible();
    await page
      .getByRole("button", { name: address("jonas") })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Abmelden" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/mail");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("Mail", () => {
  test.beforeEach(async ({ page }) => login(page));

  // The mails these tests open are copies of the seed's, newest in the inbox (own-mails.ts):
  // the seed's own slide out of the list's rendered rows once other tests filled the inbox.
  test("zeigt den Posteingang und öffnet eine Mail", async ({ page }) => {
    const offer = await copySeedMail("jonas", OFFER);
    const heating = await copySeedMail("jonas", "termin-heizung@example-privat.test");
    try {
      await page.reload();
      const list = page.getByRole("list", { name: "Posteingang" });
      await expect(list.getByText(offer.subject)).toBeVisible();
      await expect(list.getByText(heating.subject)).toBeVisible();
      const counter = page.getByText(/^\d+ ungelesen$/);
      const before = Number(((await counter.textContent()) ?? "").split(" ")[0]);
      // Am Desktop steht der ganze Text da (sr-only wäre 1 px breit), das Abzeichen nur am Handy (#598).
      expect((await counter.boundingBox())?.width).toBeGreaterThan(40);
      const head = page.locator("header").filter({ has: counter });
      await expect(
        head.getByText(before > 99 ? "99+" : String(before), { exact: true }),
      ).toBeHidden();
      await list.getByText(heating.subject).click();
      await expect(page.getByRole("heading", { name: heating.subject })).toBeVisible();
      await expect(
        page.frameLocator("iframe[title='Inhalt der Mail']").getByText("klopft seit gestern"),
      ).toBeVisible();
      // opening marks it read: the unread counter drops
      await expect(counter).toHaveText(`${before - 1} ungelesen`);
    } finally {
      await offer.remove();
      await heating.remove();
    }
  });

  test("passt die Höhe der Mail an, ohne eigene Scrollbar", async ({ page }) => {
    const offer = await copySeedMail("jonas", OFFER);
    try {
      await page.reload();
      await page.getByRole("list", { name: "Posteingang" }).getByText(offer.subject).click();
      const frame = page.locator("iframe[title='Inhalt der Mail']");
      await expect(frame.contentFrame().getByText("Keller Elektro GmbH")).toBeVisible();
      // The last paragraph's margin used to stick out of the body and made the frame scroll.
      await expect
        .poll(() =>
          frame.evaluate((element: HTMLIFrameElement) => {
            const root = element.contentDocument!.documentElement;
            return root.scrollHeight - root.clientHeight;
          }),
        )
        .toBe(0);
    } finally {
      await offer.remove();
    }
  });

  test("zeigt Anhänge", async ({ page }) => {
    const offer = await copySeedMail("jonas", OFFER);
    try {
      await page.reload();
      await page.getByRole("list", { name: "Posteingang" }).getByText(offer.subject).click();
      const attachments = page.getByRole("list", { name: "Anhänge" });
      await expect(attachments.getByText("Angebot-Wartung-2027.pdf")).toBeVisible();
      // The first page of the PDF as a thumbnail (pdf.js), not just a tile.
      const preview = attachments.getByRole("button", {
        name: "Angebot-Wartung-2027.pdf ansehen",
      });
      await expect(preview.locator("img")).toBeVisible();
      await expect
        .poll(() => preview.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(100);
      const download = page.waitForEvent("download");
      await attachments
        .getByRole("button", { name: "Angebot-Wartung-2027.pdf herunterladen" })
        .click();
      expect((await download).suggestedFilename()).toBe("Angebot-Wartung-2027.pdf");
      // Opened in a tab, it keeps its name there too: in the address and for "save".
      const request = page
        .context()
        .waitForEvent("request", (sent) => /[?&]view=1/.test(sent.url()));
      await preview.click();
      const address = (await request).url();
      expect(new URL(address).pathname).toMatch(/\/Angebot-Wartung-2027\.pdf$/);
      const answer = await page.request.get(address);
      expect(answer.headers()["content-type"]).toBe("application/pdf");
      expect(answer.headers()["content-disposition"]).toBe(
        "inline; filename*=UTF-8''Angebot-Wartung-2027.pdf",
      );
    } finally {
      await offer.remove();
    }
  });

  test("packt eine winmail.dat aus alten Outlook-Versionen aus", async ({ page }) => {
    await page.getByRole("link", { name: "Lieferanten" }).click();
    await page.getByRole("list", { name: "Lieferanten" }).getByText("Lieferschein 48211").click();
    const attachments = page.getByRole("list", { name: "Anhänge" });
    await expect(attachments).toContainText("Lieferschein-48211.pdf");
    await expect(attachments).toContainText("Datenblatt Stratos 25-1-6.txt");
    await expect(attachments).not.toContainText("winmail.dat");
    // The PDF inside gets its thumbnail and a file inside downloads as itself.
    await expect(
      attachments.getByRole("button", { name: "Lieferschein-48211.pdf ansehen" }).locator("img"),
    ).toBeVisible();
    const download = page.waitForEvent("download");
    await attachments
      .getByRole("button", { name: "Datenblatt Stratos 25-1-6.txt herunterladen" })
      .click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("Datenblatt Stratos 25-1-6.txt");
    const chunks: Buffer[] = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString("utf8")).toContain("Förderhöhe max. 6 m");
  });

  test("zeigt ein Bild im Anhang als Vorschau", async ({ page }) => {
    await openInquiry(page);
    const attachments = page.getByRole("list", { name: "Anhänge" });
    await expect(attachments).toContainText("Grundriss-EG.svg");
    await expect(
      attachments.getByRole("button", { name: "Grundriss-EG.svg ansehen" }).locator("img"),
    ).toBeVisible();
  });

  test("schreibt eine neue Mail mit Formatierung an Anna", async ({ page }) => {
    const subject = unique("Materialliste Baustelle");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    const to = page.getByRole("combobox", { name: "An" });
    await to.fill("anna");
    await page.getByRole("option", { name: /Anna Weber/ }).click();
    await page.getByLabel("Betreff").fill(subject);
    const body = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await body.click();
    await page.getByRole("button", { name: "Fett" }).click();
    await page.keyboard.type("Wichtig:");
    await page.getByRole("button", { name: "Fett" }).click();
    await page.keyboard.type(" bitte bis Freitag bestellen.");
    await page.getByRole("button", { name: "Aufzählung" }).click();
    await page.keyboard.type("Rohre");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Mail gesendet");
    await expect.poll(() => inboxSubjects("anna")).toContain(subject);

    await page.getByRole("link", { name: "Gesendet", exact: true }).click();
    await expect(page.getByRole("list", { name: "Gesendet" }).getByText(subject)).toBeVisible();
  });

  test("schreibt eine Tabelle, Farbe und Schriftgröße, die beim Empfänger ankommen", async ({
    page,
  }) => {
    const subject = unique("Preisliste Pumpen");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill("anna");
    await page.getByRole("option", { name: /Anna Weber/ }).click();
    await page.getByLabel("Betreff").fill(subject);
    const body = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await body.click();
    // Each menu gives the focus back to the text a frame later; formatWith waits for it.
    await formatWith(page, "Textfarbe", "Rot", "menuitemradio");
    await formatWith(page, "Schriftgröße", "Groß", "menuitemradio");
    await page.keyboard.type("Bitte bis Freitag");
    await page.keyboard.press("Enter");
    await formatWith(page, "Tabelle", "Tabelle einfügen (3 × 3)");
    await page.keyboard.type("Pumpe");
    await page.keyboard.press("Tab");
    await page.keyboard.type("240 €");
    // In the table the menu offers rows and columns: one more row, then it goes again.
    await formatWith(page, "Tabelle", "Zeile darunter");
    await expect(body.locator("tr")).toHaveCount(4);
    // Into the empty row below, which goes again.
    await page.keyboard.press("ArrowDown");
    await formatWith(page, "Tabelle", "Zeile löschen");
    await expect(body.locator("tr")).toHaveCount(3);
    await expect(body).toContainText("Pumpe");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Mail gesendet");

    const received = async () => {
      const client = jmapAs("anna");
      const accountId = await personalAccountId("anna");
      const [mail] = await mailsWithSubject<{
        htmlBody: { partId: string }[];
        textBody: { partId: string }[];
        bodyValues: Record<string, { value: string }>;
      }>(client, accountId, [subject], ["htmlBody", "textBody", "bodyValues"], {
        get: { fetchHTMLBodyValues: true, fetchTextBodyValues: true },
      });
      if (!mail) return null;
      const value = (parts: { partId: string }[]) => mail.bodyValues[parts[0]!.partId]!.value;
      return { html: value(mail.htmlBody), text: value(mail.textBody) };
    };
    await expect.poll(received).not.toBeNull();
    const { html, text } = (await received())!;
    // Inline styles, as Outlook and Gmail show them; the table with its lines.
    expect(html).toMatch(/font-size: ?18px/);
    expect(html).toMatch(/color: ?(#dc2626|rgb\(220, 38, 38\))/);
    expect(html).toMatch(/<table[^>]*border-collapse/);
    expect(html).toMatch(/<td[^>]*border: ?1px solid/);
    expect(text).toContain("Pumpe\t240 €");
  });

  test("behält beim Schreiben den Fokus, auch wenn die Absender spät laden", async ({ page }) => {
    // Identities arrive late, while the recipient is already being typed.
    const asksForThem = (request: Request) => (request.postData() ?? "").includes('"Identity/get"');
    const typed = Promise.withResolvers<void>();
    await page.route(/\/jmap/, async (route) => {
      if (asksForThem(route.request())) await typed.promise;
      await route.continue();
    });
    const arrived = page.waitForResponse((response) => asksForThem(response.request()));
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    const to = page.getByRole("combobox", { name: "An" });
    await to.fill("anna");
    typed.resolve();
    await (await arrived).finished();
    // Time for the app to draw what it got.
    await page.waitForTimeout(500);
    await expect(to).toBeFocused();
    await expect(page.getByRole("option", { name: /Anna Weber/ })).toBeVisible();
  });

  test("antwortet mit Zitat und Betreff Re:", async ({ page }) => {
    const dinner = await copySeedMail("jonas", "teamessen@weber-haustechnik.test");
    try {
      await page.reload();
      await page.getByRole("list", { name: "Posteingang" }).getByText(dinner.subject).click();
      await page.getByRole("link", { name: /Antworten an Anna/ }).click();
      await expect(page.getByLabel("Betreff")).toHaveValue(`Re: ${dinner.subject}`);
      await expect(page.getByRole("textbox", { name: "Ihre Nachricht …" })).toContainText(
        "schrieb Anna Weber:",
      );
      await page.keyboard.type("Ich bin dabei.");
      await page.getByRole("button", { name: "Senden", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Mail gesendet");
      await expect.poll(() => inboxSubjects("anna")).toContain(`Re: ${dinner.subject}`);
    } finally {
      await dinner.remove();
    }
  });

  test("behält, was vor dem Laden von Zitat und Signatur getippt wurde", async ({ page }) => {
    const dinner = await copySeedMail("jonas", "teamessen@weber-haustechnik.test");
    const typed = Promise.withResolvers<void>();
    try {
      await page.route("**/api/signature-details/templates", async (route) => {
        await typed.promise;
        await route.continue();
      });
      await page.reload();
      await page.getByRole("list", { name: "Posteingang" }).getByText(dinner.subject).click();
      await page.getByRole("link", { name: /Antworten an Anna/ }).click();
      const body = page.getByRole("textbox", { name: "Ihre Nachricht …" });
      await body.click();
      await page.keyboard.type("Ich bin");
      await expect(body).toHaveText("Ich bin");
      typed.resolve();
      await expect(body).toContainText("schrieb Anna Weber:");
      // Der Cursor steht noch hinter dem Getippten.
      await page.keyboard.type(" dabei.");
      await expect(body.locator("p").first()).toHaveText("Ich bin dabei.");
      await discardWritten(page);
    } finally {
      typed.resolve();
      await dinner.remove();
    }
  });

  test("leitet eine Mail als Anhang (.eml) an Anna weiter", async ({ page }) => {
    const offer = await copySeedMail("jonas", OFFER);
    const original = offer.subject;
    try {
      await page.reload();
      await page.getByRole("list", { name: "Posteingang" }).getByText(original).click();
      await page.getByRole("button", { name: "Weitere Aktionen" }).click();
      await page.getByRole("menuitem", { name: "Als Anhang weiterleiten" }).click();
      await expect(page.getByLabel("Betreff")).toHaveValue(`Fwd: ${original}`);
      await expect(page.getByText(`${original}.eml`)).toBeVisible();
      await page.getByRole("combobox", { name: "An" }).fill("anna");
      await page.getByRole("option", { name: /Anna Weber/ }).click();
      const subject = unique("Zur Ablage");
      await page.getByLabel("Betreff").fill(subject);
      await page.getByRole("button", { name: "Senden", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Mail gesendet");
      // Anna gets the original whole, as a mail in the mail.
      await expect.poll(() => attachedMails("anna", subject)).toEqual([original]);
    } finally {
      await offer.remove();
    }
  });

  test("leitet mehrere gewählte Mails als Anhänge in einer Mail weiter", async ({ page }) => {
    const subjects = [unique("Beleg A"), unique("Beleg B")];
    for (const subject of subjects) await addMail("jonas", "jonas", subject);
    // Jonas' inbox is shared with the tests after this one ("Prüfung des Absenders" opens a
    // seeded mail from the list): two more mails on top push it out of the rendered rows.
    try {
      await page.reload();
      for (const subject of subjects)
        await page.getByRole("checkbox", { name: `„${subject}“ auswählen` }).click();
      await page.getByRole("button", { name: "Als Anhang weiterleiten" }).click();
      for (const subject of subjects) await expect(page.getByText(`${subject}.eml`)).toBeVisible();
      await page.getByRole("combobox", { name: "An" }).fill("anna");
      await page.getByRole("option", { name: /Anna Weber/ }).click();
      const subject = unique("Belege");
      await page.getByLabel("Betreff").fill(subject);
      await page.getByRole("button", { name: "Senden", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Mail gesendet");
      await expect
        .poll(async () => (await attachedMails("anna", subject)).sort())
        .toEqual([...subjects].sort());
    } finally {
      await removeMails("jonas", subjects);
    }
  });

  test("legt einen Ordner an und verschiebt eine Mail hinein", async ({ page }) => {
    const folder = unique("Projekt");
    const subject = unique("Abschlagsrechnung");
    await addMail("jonas", "jonas", subject);
    await startNewFolder(page, "jonas");
    await page.getByLabel("Name des Ordners").fill(folder);
    await page.getByRole("dialog").getByRole("button", { name: "Ordner anlegen" }).click();
    await expect(page.getByRole("link", { name: folder })).toBeVisible();

    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await page.getByRole("menuitem", { name: "Verschieben nach …" }).click();
    await page.getByRole("menuitem", { name: folder }).click();
    // Im selben Postfach nennt der Hinweis nur den Ordner (#554).
    await expect(page.getByRole("status")).toContainText(`Nach „${folder}“ verschoben`);
    await expect(page.getByRole("list", { name: "Posteingang" }).getByText(subject)).toHaveCount(0);
    await page.getByRole("link", { name: folder }).click();
    await expect(page.getByRole("list", { name: folder }).getByText(subject)).toBeVisible();
  });

  test("markiert eine Mail als Spam und holt sie wieder heraus", async ({ page }) => {
    const subject = unique("Gewinnspiel");
    await addMail("jonas", "jonas", subject);
    /** The mail's keywords on the server, to see what the spam filter learns from. */
    const keywords = async () => {
      const client = jmapAs("jonas");
      const accountId = await personalAccountId("jonas");
      const [mail] = await mailsWithSubject<{ keywords: object }>(
        client,
        accountId,
        [subject],
        ["keywords"],
      );
      return Object.keys(mail?.keywords ?? {});
    };
    const inbox = page.getByRole("list", { name: "Posteingang" });
    await inbox.getByText(subject).click();
    await page.getByRole("button", { name: "Als Spam markieren" }).click();
    await expect(page.getByRole("status")).toContainText("Als Spam markiert.");
    await expect(inbox.getByText(subject)).toHaveCount(0);
    await expect.poll(keywords).toContain("$junk");

    await page.getByRole("link", { name: "Spam" }).click();
    await page.getByRole("list", { name: "Spam" }).getByText(subject).click();
    await page.getByRole("button", { name: "Kein Spam" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "In den Posteingang verschoben." }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Posteingang" }).first().click();
    await expect(inbox.getByText(subject)).toBeVisible();
    await expect.poll(keywords).toContain("$notjunk");
    expect(await keywords()).not.toContain("$junk");
  });

  test("archiviert und löscht", async ({ page }) => {
    const subject = unique("Bestellung versandt");
    await addMail("jonas", "jonas", subject);
    const inbox = page.getByRole("list", { name: "Posteingang" });
    await inbox.getByText(subject).click();
    // The toolbar's actions look alike: icons alone where the pane is narrow (1280 px), every
    // one with its name where it is wide; the rarer ones are under "Weitere Aktionen".
    const toolbar = ["Archivieren", "Löschen", "Als Spam markieren", "Wiedervorlage"];
    for (const name of toolbar) {
      await expect(page.getByRole("button", { name, exact: true }).getByText(name)).toBeHidden();
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    for (const name of toolbar) {
      await expect(page.getByRole("button", { name, exact: true }).getByText(name)).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Verschieben nach …" })).toHaveCount(0);
    await page.getByRole("button", { name: "Archivieren" }).click();
    await expect(inbox.getByText(subject)).toHaveCount(0);
    await page.getByRole("link", { name: "Archiv" }).click();
    await page.getByRole("list", { name: "Archiv" }).getByText(subject).click();
    await page.getByRole("button", { name: "Löschen" }).click();
    await page.getByRole("link", { name: "Papierkorb" }).click();
    await expect(page.getByRole("list", { name: "Papierkorb" }).getByText(subject)).toBeVisible();
  });

  test("arbeitet im gemeinsamen Postfach info@ und antwortet als info@", async ({ page }) => {
    await openInquiry(page);
    await page.getByRole("link", { name: /Antworten an Thomas/ }).click();
    await expect(page.getByLabel("Von", { exact: true })).toContainText(
      /info@weber-haustechnik\.test/,
    );
  });
});

test.describe("Gemeinsames Postfach erkennen und verschieben", () => {
  test.beforeEach(async ({ page }) => login(page));

  test("sagt in der Mail und in der Seitenleiste, dass sie in info@ liegt", async ({ page }) => {
    const request = await copySeedMail("jonas", "anfrage-neubau@example-privat.test", {
      mailbox: "info",
    });
    const offer = await copySeedMail("jonas", OFFER);
    try {
      await page.reload();
      await openMailbox(page, "info");
      await page.getByRole("list", { name: "Posteingang" }).getByText(request.subject).click();
      await expect(
        page.getByText("Gemeinsames Postfach info@weber-haustechnik.test", { exact: true }),
      ).toBeVisible();
      // Der Posteingang von info@ ist markiert; oben bleiben die Ordner des eigenen Postfachs.
      await expect(
        mailboxNav(page, "info").getByRole("link", { name: /^Posteingang/ }),
      ).toHaveAttribute("aria-current", "page");
      // Das eigene Postfach hat keinen solchen Hinweis.
      await mailboxNav(page, "jonas")
        .getByRole("link", { name: /^Posteingang/ })
        .click();
      await page.getByRole("list", { name: "Posteingang" }).getByText(offer.subject).click();
      await expect(page.getByRole("heading", { name: offer.subject })).toBeVisible();
      await expect(page.getByText(/^Gemeinsames Postfach/)).toHaveCount(0);
    } finally {
      await request.remove();
      await offer.remove();
    }
  });

  test("verschiebt eine Mail aus info@ in einen eigenen Ordner", async ({ page }) => {
    const subject = unique("Rechnung Heizöl");
    await addMail("jonas", "info", subject);
    await openMailbox(page, "info");
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await page.getByRole("menuitem", { name: "Verschieben nach …" }).click();
    // Grouped by mailbox: info@'s folders first, then the own ones.
    const menu = page.getByRole("menu", { name: "Verschieben nach …" });
    await expect(menu).toContainText("info@weber-haustechnik.test");
    await expect(menu).toContainText("Mein Postfach");
    await menu.getByRole("menuitem", { name: "Steuerberater" }).click();
    // Aus info@ ins eigene Postfach: Der Hinweis nennt das Ziel, wie beim Ziehen (#554).
    await expect(page.getByRole("status")).toContainText(
      `Nach „Steuerberater“ in ${address("jonas")} verschoben`,
    );
    await expect(page.getByRole("list", { name: "Posteingang" }).getByText(subject)).toHaveCount(0);

    // Die eigenen Ordner stehen oben, auch während info@ offen ist.
    await page.getByRole("link", { name: "Steuerberater" }).click();
    await page.getByRole("list", { name: "Steuerberater" }).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  });

  test("zieht eine Mail aus Alle Posteingänge auf einen Ordner", async ({ page }) => {
    const subject = unique("Lieferschein Rohre");
    await addMail("jonas", "info", subject);
    await page.getByRole("link", { name: /Alle Posteingänge/ }).click();
    const row = page.getByRole("list", { name: "Alle Posteingänge" }).getByRole("link", {
      name: new RegExp(subject),
    });
    await expect(row).toContainText("info@");
    await row.dragTo(page.getByRole("link", { name: "Lieferanten" }));
    // Aus info@ ins eigene Postfach: Der Hinweis nennt das Ziel (#554).
    await expect(page.getByRole("status")).toHaveText(
      `Nach „Lieferanten“ in ${address("jonas")} verschoben`,
    );
    await expect(row).toHaveCount(0);

    await page.getByRole("link", { name: "Lieferanten" }).click();
    await expect(page.getByRole("list", { name: "Lieferanten" }).getByText(subject)).toBeVisible();
  });
});

test.describe("Prüfung des Absenders", () => {
  test.beforeEach(async ({ page }) => login(page));

  const open = async (page: Page, subject: string) => {
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  };

  test("warnt vor einer Mail von außen, die sich als die eigene Firma ausgibt", async ({
    page,
  }) => {
    const subject = unique("Dringend: Überweisung heute noch");
    await deliverMail({
      from: address("jonas"),
      fromName: "Jonas Weber",
      to: address("jonas"),
      subject,
      body: "Bitte heute noch 9.800 Euro an den neuen Lieferanten überweisen.",
    });
    await open(page, subject);
    await expect(page.getByRole("alert")).toContainText(
      "gibt sich als Absender aus weber-haustechnik.test aus, kam aber von außen",
    );
    await page.getByRole("button", { name: "Details anzeigen" }).click();
    const details = page.getByRole("region", { name: "Details der Mail" });
    await expect(details).toContainText("Ohne Nachweis");
    await expect(details.getByRole("listitem").filter({ hasText: "DMARC" })).toContainText(
      "nicht eingerichtet",
    );
  });

  test("warnt, wenn Antworten an eine andere Adresse gehen @phone", async ({ page }) => {
    const subject = unique("Neue Bankverbindung");
    await deliverMail({
      from: "petra@keller-elektro.test",
      fromName: "Petra Keller",
      to: address("jonas"),
      replyTo: "petra@konto-wechsel.example",
      subject,
      body: "Bitte überweisen Sie künftig auf unser neues Konto.",
    });
    await open(page, subject);
    await expect(page.getByRole("alert")).toContainText(
      "Antworten gehen an petra@konto-wechsel.example, nicht an den Absender petra@keller-elektro.test",
    );
    await page.getByRole("button", { name: "Details anzeigen" }).click();
    await expect(page.getByRole("region", { name: "Details der Mail" })).toContainText(
      "Antwort an",
    );
    await page.getByRole("button", { name: "Details ausblenden" }).click();
    await expect(page.getByRole("region", { name: "Details der Mail" })).toHaveCount(0);
  });

  /**
   * Die Schnellantwort unter der Warnung nennt die lange Reply-To-Adresse statt des Namens. Sie
   * sprengt den Knopf nicht.
   */
  const quickReplyNamesReplyTo = async (page: Page) => {
    const subject = unique("Zahlungsavis");
    await deliverMail({
      from: "petra@keller-elektro.test",
      fromName: "Petra Keller",
      to: address("jonas"),
      replyTo: "buchhaltung.rechnungseingang@konto-wechsel.example",
      subject,
      body: "Bitte bestätigen Sie die neue Bankverbindung per Antwort.",
    });
    await open(page, subject);
    await expect(page.getByRole("alert")).toBeVisible();
    const reply = page.getByRole("link", { name: /^Antworten an / });
    await expect(reply).toHaveText(
      "Antworten an buchhaltung.rechnungseingang@konto-wechsel.example",
    );
    const box = (await reply.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    // Der Knopf hat die ganze Reihe: Die Domain steht ganz, gekürzt wird höchstens vor dem @.
    const domain = reply.getByText("konto-wechsel.example").locator("..");
    expect(await domain.evaluate((part) => part.scrollWidth <= part.clientWidth)).toBe(true);
    return reply;
  };

  test("nennt in der Schnellantwort die Reply-To-Adresse statt des Namens", async ({ page }) => {
    const reply = await quickReplyNamesReplyTo(page);
    // „Allen antworten“ und „Weiterleiten“ stehen zusammen in der Reihe darunter.
    const row = reply.locator("xpath=ancestor::div[1]");
    const all = (await row.getByRole("link", { name: "Allen antworten" }).boundingBox())!;
    const forward = (await row.getByRole("link", { name: "Weiterleiten" }).boundingBox())!;
    expect(forward.y).toBe(all.y);
  });

  test("nennt in der Schnellantwort die Reply-To-Adresse, auch am Handy @phone", async ({
    page,
  }) => {
    await quickReplyNamesReplyTo(page);
  });

  test("lässt einen langen Namen ohne Warnung nicht aus der Schnellantwort laufen", async ({
    page,
  }) => {
    // Bei 1024 px bleiben dem Knopf neben „Allen antworten“ und „Weiterleiten“ rund 220 px.
    await page.setViewportSize({ width: 1024, height: 900 });
    const subject = unique("Entwurf Jahresabschluss");
    await deliverMail({
      from: "kanzlei@braun-steuer.test",
      fromName: "Steuerberatungsgesellschaft Braun mbH",
      to: address("jonas"),
      subject,
      body: "Anbei der Entwurf des Jahresabschlusses.",
    });
    await open(page, subject);
    await expect(page.getByRole("alert")).toHaveCount(0);
    const reply = page.getByRole("link", { name: "Antworten an Steuerberatungsgesellschaft …" });
    await expect(reply).toBeVisible();
    // Der Text bleibt im Knopf und läuft nicht über „Allen antworten“.
    expect(await reply.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(true);
  });

  const lineOf = (page: Page, subject: string) =>
    page.getByRole("list", { name: "Posteingang" }).getByRole("link").filter({ hasText: subject });

  test("warnt vor einer Domain, die der eigenen ähnelt", async ({ page }) => {
    const fake = await copySeedMail("jonas", "bankverbindung@weber-haustechnlk.test");
    try {
      await page.reload();
      await expect(lineOf(page, fake.subject)).toContainText("Ähnliche Domain");
      await open(page, fake.subject);
      await expect(page.getByRole("alert")).toContainText(
        "Die Domain weber-haustechnlk.test sieht aus wie weber-haustechnik.test, gehört aber jemand anderem",
      );
    } finally {
      await fake.remove();
    }
  });

  test("warnt vor einer Domain, die einem Partner ähnelt, auch ohne Hinweis „Extern“ @phone", async ({
    page,
  }) => {
    // Keller Elektro as a partner, the hint switched off: for this page only (helpers.ts).
    await page.route("**/api/company/external-hint", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const real = (await (await route.fetch()).json()) as { domains: string[] };
      await route.fulfill({
        json: { ...real, enabled: false, partners: ["keller-elektro.test"] },
      });
    });
    await page.reload();
    const subject = unique("Rechnung 2026-131");
    await deliverMail({
      from: "buchhaltung@keller-elektro-gmbh.test",
      fromName: "Keller Elektro Buchhaltung",
      to: address("jonas"),
      subject,
      body: "Anbei die Rechnung, zahlbar an unsere neue Bankverbindung.",
    });
    await expect(lineOf(page, subject)).toContainText("Ähnliche Domain");
    await expect(lineOf(page, subject)).not.toContainText("Extern");
    await open(page, subject);
    await expect(page.getByRole("alert")).toContainText(
      "Die Domain keller-elektro-gmbh.test sieht aus wie keller-elektro.test, gehört aber jemand anderem",
    );
  });

  test("warnt, wenn der Name eines Kollegen von einer fremden Adresse kommt", async ({ page }) => {
    const fake = await copySeedMail("jonas", "ueberweisung@freemail.test");
    try {
      await page.reload();
      await expect(lineOf(page, fake.subject)).toContainText("Name passt nicht");
      await open(page, fake.subject);
      await expect(page.getByRole("alert")).toContainText(
        "Der Name gehört zu Jonas Weber, die Adresse jonas.weber.privat@freemail.test aber nicht",
      );
    } finally {
      await fake.remove();
    }
  });

  test("warnt vor dem Namen einer Kollegin von außen, nicht vor ihrer Adresse @phone", async ({
    page,
  }) => {
    const subject = unique("Kurze Frage");
    // Lang und ohne Bindestrich: Die Warnung muss sie umbrechen, statt aus dem Bild zu laufen.
    const foreign = "annaweberbuchhaltungzahlungsverkehr@privatpostfachfreemail.test";
    await deliverMail({
      from: foreign,
      fromName: "Weber, Anna",
      to: address("jonas"),
      subject,
      body: "Kannst du mir kurz deine Handynummer schicken?",
    });
    await expect(lineOf(page, subject)).toContainText("Name passt nicht");
    await open(page, subject);
    const alert = page.getByRole("alert");
    await expect(alert).toContainText(
      `Der Name gehört zu Anna Weber, die Adresse ${foreign} aber nicht`,
    );
    const line = alert.locator("p").first();
    expect(await line.evaluate((p) => p.scrollWidth <= p.clientWidth)).toBe(true);
  });

  test("zeigt bei einer internen Mail Details, aber keine Warnung", async ({ page }) => {
    const dinner = await copySeedMail("jonas", "teamessen@weber-haustechnik.test");
    try {
      await page.reload();
      await open(page, dinner.subject);
      await expect(page.getByRole("alert")).toHaveCount(0);
      await page.getByRole("button", { name: "Details anzeigen" }).click();
      const details = page.getByRole("region", { name: "Details der Mail" });
      await expect(details).toContainText("Anna Weber <anna@weber-haustechnik.test>");
      await expect(details).toContainText("Nicht geprüft");
    } finally {
      await dinner.remove();
    }
  });
});

test("sendet aus dem gemeinsamen Postfach als info@", async ({ page }) => {
  const subject = unique("Rückruf Kundin");
  await login(page);
  await openMailbox(page, "info");
  await page.getByRole("link", { name: "Neue Mail" }).first().click();
  await expect(page.getByLabel("Von", { exact: true })).toContainText(/info@/);
  await page.getByRole("combobox", { name: "An" }).fill("anna@weber-haustechnik.test");
  await page.keyboard.press("Enter");
  await page.getByLabel("Betreff").fill(subject);
  await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
  await page.keyboard.type("Bitte Frau Sommer zurückrufen.");
  await page.getByRole("button", { name: "Senden", exact: true }).click();
  // Sent, or an error toast; a failure then names the error instead of only timing out (this
  // test failed now and then in full runs, showing just the composer's "Entwurf gespeichert").
  await expect(
    page.getByRole("status").filter({ hasText: "Mail gesendet" }).or(page.getByRole("alert")),
  ).toBeVisible({ timeout: 15_000 });
  expect(await page.getByRole("alert").allTextContents()).toEqual([]);
  await expect
    .poll(async () => (await inboxMails("anna")).find((mail) => mail.subject === subject)?.from)
    .toBe(address("info"));
  // The sender name says who wrote it, for the customer and in the shared Sent folder.
  const mail = (await inboxMails("anna")).find((m) => m.subject === subject);
  expect(mail?.fromName).toMatch(/^Jonas Weber \(.+\)$/);
});

test.describe("Postfach nur zum Lesen", () => {
  /** Jonas (a member of info@) shares its inbox with Max for reading only. */
  const share = async (rights: Record<string, boolean> | null) => {
    const client = jmapAs("jonas");
    const session = await client.getSession();
    const info = Object.entries(session.accounts).find(([, a]) => a.name === address("info"))![0];
    const max = await personalAccountId("max");
    const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
      "Mailbox/get",
      { accountId: info, properties: ["role"] },
    );
    const inbox = list.find((mailbox) => mailbox.role === "inbox")!.id;
    await client.call("Mailbox/set", {
      accountId: info,
      update: { [inbox]: { shareWith: rights ? { [max]: rights } : {} } },
    });
  };

  test.afterEach(() => share(null));

  test("zeigt info@ ohne Löschen und antwortet vom eigenen Konto", async ({ page }) => {
    await share({ mayReadItems: true, maySetSeen: true });
    await login(page, "max");
    await openInquiry(page);
    await expect(page.getByRole("heading", { name: "Anfrage Wärmepumpe Neubau" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Archivieren" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Löschen" })).toHaveCount(0);
    await page.getByRole("link", { name: "Antworten" }).first().click();
    await expect(page.getByLabel("Von", { exact: true })).toContainText(/max@/);
  });
});

/**
 * Opens a newsletter laid out 600 px wide, without rules for small screens, and checks that it
 * fits its frame: nothing sticks out on the right, the right edge is on the screen. Returns the
 * scale it got (use-fitted-frame.ts). It holds a block of a fixed width, like a banner: a table of
 * text alone shrinks to the frame by itself (`table { max-width: 100% }` in mailDocument).
 */
const openWideMail = async (page: Page) => {
  const subject = unique("Newsletter breit");
  await addMail(
    "jonas",
    "jonas",
    subject,
    undefined,
    `<!doctype html><html><body>
<table width="600" style="width:600px"><tr><td>
<div style="width:600px;font-size:32px">Robust und langlebig<span style="float:right">Ganz rechts</span></div>
</td></tr></table></body></html>`,
  );
  await login(page);
  await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
  const frame = page.locator("iframe[title='Inhalt der Mail']");
  const body = frame.contentFrame();
  await expect(body.getByText("Ganz rechts")).toBeVisible();
  await expect
    .poll(() =>
      frame.evaluate((element: HTMLIFrameElement) => {
        const root = element.contentDocument!.documentElement;
        return root.scrollWidth - root.clientWidth;
      }),
    )
    .toBeLessThanOrEqual(0);
  await expect(body.getByText("Ganz rechts")).toBeInViewport({ ratio: 1 });
  return frame.evaluate((element: HTMLIFrameElement) =>
    Number(element.contentDocument!.body.style.zoom || 1),
  );
};

test.describe("Breite HTML-Mail", () => {
  test("passt am Desktop in den Lesebereich", async ({ page }) => {
    // Scaled only as far as the pane needs: beside the contact panel it may be under 600 px.
    expect(await openWideMail(page)).toBeLessThanOrEqual(1);
  });

  test.describe("am Tablet", () => {
    // Portrait: list and mail side by side, the mail's pane narrower than the newsletter.
    test.use({ viewport: { width: 820, height: 1180 } });

    test("verkleinert sie auf die Breite des Lesebereichs", async ({ page }) => {
      expect(await openWideMail(page)).toBeLessThan(1);
    });
  });
});

test.describe("Mail am Handy @phone", () => {
  test("Liste, Mail, zurück und Ordner", async ({ page }) => {
    // Its own mail, on top: the seed's may be below the screen when other tests added many.
    const subject = unique("Angebot Wartung Handy");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await expect(
      page.getByRole("navigation", { name: "Apps" }).getByRole("link", { name: "Mail" }),
    ).toBeVisible();
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeHidden();
    // The toolbar fits on one line: its actions are on the screen as icons (all names give
    // way alike), the page no wider than it.
    for (const name of ["Archivieren", "Löschen", "Als Spam markieren", "Weitere Aktionen"]) {
      const button = page.getByRole("button", { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      await expect(button.getByText(name)).toBeHidden();
    }
    // The rarer ones are in the menu.
    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await expect(page.getByRole("menuitem", { name: "Verschieben nach …" })).toBeVisible();
    await page.keyboard.press("Escape");
    const width = page.viewportSize()?.width ?? 0;
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.getByRole("button", { name: "Zurück" }).click();
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
    await page.getByRole("link", { name: address("jonas") }).click();
    await expect(page.getByRole("link", { name: "Papierkorb" })).toBeVisible();
  });

  test("steht nach Mail und Zurück an derselben Stelle der Liste @phone", async ({ page }) => {
    // The seed's inbox is longer than the phone's screen; no mails of its own, which would push
    // the shared mailboxes' rows out of other tests' sight.
    await login(page);
    const list = page.getByRole("list", { name: "Posteingang" });
    await expect(list.getByRole("listitem").first()).toBeVisible();
    // Am Handy scrollt der Kopf mit (#604): der Bereich um Kopf und Liste.
    const scroller = page.locator("[data-list-scroller]");
    /** The scroll position and the row at the top of the list. */
    const place = () =>
      scroller.evaluate((element) => {
        const top = element.getBoundingClientRect().top;
        const row = [...element.querySelectorAll("li")]
          .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
          .find((li) => li.getBoundingClientRect().bottom > top + 1);
        return { scrollTop: Math.round(element.scrollTop), row: row?.dataset.index };
      });
    // Down in small steps, as a finger does: the rows passed on the way get measured, and only
    // rows measured before were thrown off when the list was hidden.
    for (let step = 0; step < 6; step++) {
      await scroller.evaluate((element) => element.scrollBy(0, 120));
      await page.waitForTimeout(80);
    }
    let before = await place();
    await expect
      .poll(async () => {
        const now = await place();
        const settled = JSON.stringify(now) === JSON.stringify(before);
        before = now;
        return settled && now.scrollTop > 0;
      })
      .toBe(true);

    await list.locator(`li[data-index="${Number(before.row) + 1}"]`).click();
    await expect(page.getByRole("button", { name: "Zurück" })).toBeVisible();
    await expect(list).toBeHidden();
    await page.getByRole("button", { name: "Zurück" }).click();
    await expect(list).toBeVisible();
    await expect.poll(place).toEqual(before);
  });

  test("verkleinert eine breite HTML-Mail auf die Breite des Handys @phone", async ({ page }) => {
    expect(await openWideMail(page)).toBeLessThan(1);
  });

  test("erreicht im Schreibfenster jede Aktion, ohne dass die Seite breiter wird @phone", async ({
    page,
  }) => {
    await login(page);
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    const form = page.getByRole("form", { name: "Neue Mail" });
    await form.getByLabel("Betreff").fill(unique("Aktionen am Handy"));
    const width = page.viewportSize()?.width ?? 0;
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    for (const name of [
      "Senden",
      "Später senden",
      "Datei anhängen",
      "Verwerfen",
      "Weitere Aktionen",
    ]) {
      await expect(form.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
    }

    // The less-used actions sit in "Weitere Aktionen"; the toggles stay on while it is open.
    await form.getByRole("button", { name: "Weitere Aktionen" }).click();
    const menu = page.getByRole("menu");
    // Radix places the menu on device pixels (Pixel 7: 2.625 per CSS px), so its edges are
    // fractional, and Chromium's IntersectionObserver then reports a fully visible item as
    // 0.99999988 instead of 1. Fully visible here means all but a rounding error.
    const whole = { ratio: 0.999 };
    for (const name of [
      "Lesebestätigung anfordern",
      "Zustellbestätigung anfordern",
      "Vertraulich senden",
    ]) {
      const toggle = menu.getByRole("menuitemcheckbox", { name });
      await expect(toggle).toBeInViewport(whole);
      await expect(toggle).toHaveAttribute("aria-checked", "false");
    }
    await menu.getByRole("menuitemcheckbox", { name: "Lesebestätigung anfordern" }).click();
    await expect(
      menu.getByRole("menuitemcheckbox", { name: "Lesebestätigung anfordern" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(menu.getByRole("menuitem", { name: "Als Entwurf speichern" })).toBeInViewport(
      whole,
    );
    await page.keyboard.press("Escape");
    await discardWritten(page);
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Nachrichtenliste" })).toBeFocused();

    // "Als Entwurf speichern" from the menu saves and closes the mail.
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await form.getByLabel("Betreff").fill(unique("Entwurf am Handy"));
    await form.getByRole("button", { name: "Weitere Aktionen" }).click();
    await page.getByRole("menuitem", { name: "Als Entwurf speichern" }).click();
    // Nicht „Entwurf gespeichert um …“ im Formular, das noch einen Augenblick dasteht.
    await expect(
      page.getByRole("status").filter({ hasText: /^Entwurf gespeichert$/ }),
    ).toBeVisible();
    await expect(form).toHaveCount(0);
  });

  test("zeigt am Handy, warum nicht verschlüsselt werden kann @phone", async ({ page }) => {
    await login(page);
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    const form = page.getByRole("form", { name: "Neue Mail" });
    // From info@ there is never an own key for the sender, so encrypting is blocked.
    const from = form.getByLabel("Von", { exact: true });
    await from.click();
    await page.getByRole("option").filter({ hasText: "info@" }).first().click();
    await form.getByLabel("Betreff").fill(unique("Vertraulich am Handy"));
    await form.getByRole("button", { name: "Weitere Aktionen" }).click();
    const menu = page.getByRole("menu");
    await menu.getByRole("menuitemcheckbox", { name: "Lesebestätigung anfordern" }).click();
    await menu.getByRole("menuitemcheckbox", { name: "Vertraulich senden" }).click();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    // With the menu closed the warning stays in sight, and the trigger takes its colour.
    await expect(
      form.getByRole("status").filter({ hasText: /Verschlüsseln geht nur|eigenen Schlüssel/ }),
    ).toBeVisible();
    await expect(form.getByRole("button", { name: "Weitere Aktionen" })).toHaveClass(/text-warn/);
    await expect(form.getByRole("button", { name: "Weitere Aktionen" })).toBeFocused();
    await discardWritten(page);
  });

  test("führt nach einer Antwort zurück in die Mail @phone", async ({ page }) => {
    const subject = unique("Termin Wartung");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await page
      .getByRole("link", { name: /^Antworten/ })
      .first()
      .click();
    const form = page.getByRole("form", { name: "Neue Mail" });
    await expect(form.getByLabel("Betreff")).toHaveValue(`Re: ${subject}`);
    // Unchanged, it goes without a question.
    await form.getByRole("button", { name: "Verwerfen" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("main", { name: "Mail" })).toBeFocused();
  });

  test("lädt für Liste und Mail keine Verschlüsselung nach @phone", async ({ page }) => {
    // OpenPGP.js and node-forge (some 200 kB with gzip) only for a mail that needs them.
    const subject = unique("Rückruf Heizung Handy");
    await addMail("jonas", "jonas", subject);
    const loaded: string[] = [];
    page.on("request", (request) => loaded.push(request.url()));
    await login(page);
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    expect(loaded.filter((url) => /openpgp|node-forge/.test(url))).toEqual([]);
  });
});

/** A red 60 × 40 PNG. */
const RED_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAADwAAAAoCAIAAAAt2Q6oAAAAO0lEQVR42u3OQQkAAAgEsEtz/QMZxhQ+hMECLNO+E2lpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlp6UsL/qHXl2FUdv0AAAAASUVORK5CYII=";

test.describe("Entwürfe", () => {
  test.beforeEach(async ({ page }) => login(page));

  test("speichert automatisch, öffnet den Entwurf wieder und sendet ihn", async ({ page }) => {
    const subject = unique("Angebot Bad");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill("anna@weber-haustechnik.test");
    await page.keyboard.press("Enter");
    await page.getByLabel("Betreff").fill(subject);
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
    await page.keyboard.type("Erster Teil.");
    await expect(page.getByText(/Entwurf gespeichert um/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Schließen" }).click();

    await page.getByRole("link", { name: /Entwürfe/ }).click();
    await page.getByRole("list", { name: "Entwürfe" }).getByText(subject).click();
    await expect(page.getByRole("textbox", { name: "Betreff" })).toHaveValue(subject);
    const body = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await expect(body).toContainText("Erster Teil.");
    await body.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Zweiter Teil.");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();
    await expect.poll(() => inboxSubjects("anna")).toContain(subject);
    await expect(page.getByRole("list", { name: "Entwürfe" }).getByText(subject)).toHaveCount(0);
  });

  test("ein Bild im Text bleibt im Entwurf und kommt als Inline-Bild an", async ({ page }) => {
    const subject = unique("Foto Baustelle");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill("anna@weber-haustechnik.test");
    await page.keyboard.press("Enter");
    await page.getByLabel("Betreff").fill(subject);
    const body = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await body.click();
    await page.keyboard.type("So sieht es aus:");
    await page.keyboard.press("Enter");
    // The picker behind „Bild einfügen“: a red 60 × 40 PNG.
    await page.locator('input[type="file"][accept^="image/png"]').setInputFiles({
      name: "baustelle.png",
      mimeType: "image/png",
      buffer: Buffer.from(RED_PNG, "base64"),
    });
    const image = body.locator('img[alt="baustelle.png"]');
    await expect(image).toHaveCount(1);
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(60);
    // Dragged by its lower right corner to twice the width; the height follows.
    await image.click();
    const corner = (await body.locator('[data-resize-handle="bottom-right"]').boundingBox())!;
    await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
    await page.mouse.down();
    await page.mouse.move(corner.x + 30, corner.y + 20, { steps: 5 });
    await page.mouse.move(corner.x + 60, corner.y + 40, { steps: 5 });
    await page.mouse.up();
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.width))
      .toBeGreaterThan(100);
    await page.getByRole("button", { name: "Als Entwurf speichern" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Entwurf gespeichert" })).toBeVisible();

    // Opened again, the draft still shows the picture.
    await page.getByRole("link", { name: /Entwürfe/ }).click();
    await page.getByRole("list", { name: "Entwürfe" }).getByText(subject).click();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(60);
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();

    const received = async () => {
      const client = jmapAs("anna");
      const accountId = await personalAccountId("anna");
      const [mail] = await mailsWithSubject<{
        bodyStructure: { subParts?: { type: string; subParts?: { type: string }[] }[] };
        htmlBody: { partId: string }[];
        attachments: { cid: string | null; disposition: string | null; type: string }[];
        bodyValues: Record<string, { value: string }>;
      }>(client, accountId, [subject], ["bodyStructure", "htmlBody", "attachments", "bodyValues"], {
        get: { fetchHTMLBodyValues: true },
      });
      return mail ?? null;
    };
    await expect.poll(received).not.toBeNull();
    const mail = (await received())!;
    const picture = mail.attachments.find((part) => part.type === "image/png");
    expect(picture?.disposition).toBe("inline");
    expect(picture?.cid).toBeTruthy();
    const html = mail.bodyValues[mail.htmlBody[0]!.partId]!.value;
    expect(html).toContain(`src="cid:${picture!.cid!.replace(/^<|>$/g, "")}"`);
    const sent = html.match(/<img [^>]*src="cid:[^>]*>/)?.[0] ?? "";
    expect(Number(sent.match(/width="(\d+)"/)?.[1])).toBeGreaterThan(100);
    expect(JSON.stringify(mail.bodyStructure)).toContain("multipart/related");
  });

  test("ein Bild, das nach dem Speichern zurück in den Text kommt, geht mit", async ({ page }) => {
    const subject = unique("Foto Heizraum");
    // How many pictures the text of the draft on the server shows: tells when an autosave went
    // through.
    const draftPictures = async () => {
      const client = jmapAs("jonas");
      const accountId = await personalAccountId("jonas");
      const list = await mailsWithSubject<{
        htmlBody: { partId: string }[];
        bodyValues: Record<string, { value: string }>;
      }>(client, accountId, [subject], ["htmlBody", "bodyValues"], {
        get: { fetchHTMLBodyValues: true },
      });
      if (list.length !== 1) return -1;
      const html = list[0]!.bodyValues[list[0]!.htmlBody[0]!.partId]?.value ?? "";
      return html.match(/src="cid:/g)?.length ?? 0;
    };
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill("anna@weber-haustechnik.test");
    await page.keyboard.press("Enter");
    await page.getByLabel("Betreff").fill(subject);
    const body = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await body.click();
    await page.keyboard.type("Der Heizraum:");
    await page.keyboard.press("Enter");
    await page.locator('input[type="file"][accept^="image/png"]').setInputFiles({
      name: "heizraum.png",
      mimeType: "image/png",
      buffer: Buffer.from(RED_PNG, "base64"),
    });
    const image = body.locator('img[alt="heizraum.png"]');
    await expect(image).toHaveCount(1);
    await expect.poll(draftPictures, { timeout: 15_000 }).toBe(1);
    // Taken out of the text (the draft is saved without it), then brought back with „Rückgängig“.
    await image.click();
    await page.keyboard.press("Delete");
    await expect(image).toHaveCount(0);
    await expect.poll(draftPictures, { timeout: 15_000 }).toBe(0);
    await body.focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(image).toHaveCount(1);
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Mail gesendet" }).or(page.getByRole("alert")),
    ).toBeVisible({ timeout: 15_000 });
    expect(await page.getByRole("alert").allTextContents()).toEqual([]);
    await expect.poll(() => inboxSubjects("anna")).toContain(subject);
  });

  test("sendet, während der Entwurf gerade gespeichert wird", async ({ page }) => {
    const subject = unique("Termin Wartung");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill("anna@weber-haustechnik.test");
    await page.keyboard.press("Enter");
    await page.getByLabel("Betreff").fill(subject);
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
    await page.keyboard.type("Erster Teil.");
    await expect(page.getByText(/Entwurf gespeichert um/)).toBeVisible({ timeout: 10_000 });

    // Hold the next draft save back, so the send waits for it.
    let saveStarted: () => void = () => undefined;
    const saving = new Promise<void>((resolve) => {
      saveStarted = resolve;
    });
    await page.route(/\/jmap/, async (route) => {
      const body = route.request().postData() ?? "";
      if (body.includes('"Email/set"') && !body.includes("EmailSubmission/set")) {
        saveStarted();
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      await route.continue();
    });
    await page.keyboard.type(" Zweiter Teil.");
    await saving;
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Mail gesendet" }).or(page.getByRole("alert")),
    ).toBeVisible({ timeout: 15_000 });
    expect(await page.getByRole("alert").allTextContents()).toEqual([]);
    await expect.poll(() => inboxSubjects("anna")).toContain(subject);
    await page.getByRole("link", { name: /Entwürfe/ }).click();
    await expect(page.getByRole("list", { name: "Entwürfe" }).getByText(subject)).toHaveCount(0);
  });

  test("verwirft eine leere Mail ohne Rückfrage", async ({ page }) => {
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    const form = page.getByRole("form", { name: "Neue Mail" });
    await form.getByRole("button", { name: "Verwerfen" }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });

  test("verwirft einen Entwurf ganz", async ({ page }) => {
    const subject = unique("Notiz");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByLabel("Betreff").fill(subject);
    await expect(page.getByText(/Entwurf gespeichert um/)).toBeVisible({ timeout: 10_000 });
    const form = page.getByRole("form", { name: "Neue Mail" });
    const question = page.getByRole("alertdialog", { name: "Mail verwerfen?" });
    await form.getByRole("button", { name: "Verwerfen" }).click();
    await question.getByRole("button", { name: "Abbrechen" }).click();
    await expect(form.getByLabel("Betreff")).toHaveValue(subject);
    await expect(form.getByRole("button", { name: "Verwerfen" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(form.getByLabel("Betreff")).toHaveValue(subject);
    await discardWritten(page);
    await expect(form).toHaveCount(0);
    // Not at the top of the page: the keyboard goes on in the list.
    await expect(page.getByRole("region", { name: "Nachrichtenliste" })).toBeFocused();
    await page.getByRole("link", { name: /Entwürfe/ }).click();
    await expect(page.getByRole("list", { name: "Entwürfe" }).getByText(subject)).toHaveCount(0);
  });
});

test.describe("Sicherheit", () => {
  test("eine Mail mit XSS-Tricks führt nichts aus", async ({ page }) => {
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    // The seed's mail with the usual tricks, as a copy on top of the inbox (own-mails.ts).
    const tricks = await copySeedMail("jonas", "xss-test@phish.test");
    try {
      await login(page);
      await page.getByText(tricks.subject).click();
      const body = page.frameLocator('iframe[title="Inhalt der Mail"]');
      await expect(body.getByText("Betrag: 1.234,56 €")).toBeVisible();
      await expect(body.getByText("Rechnung öffnen")).toBeVisible();
      await expect(body.locator('[href^="javascript:" i], [src^="javascript:" i]')).toHaveCount(0);
      // The mail's own content lives in <body>; the <head> is Kontext's, with its CSP.
      await expect(
        body.locator("body").locator("script, iframe, object, embed, base[href], meta[http-equiv]"),
      ).toHaveCount(0);
      await expect(body.locator('head meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
      await expect(body.locator("[onload], [onerror], [onclick]")).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as { __xss?: string }).__xss)).toBeUndefined();
      expect(dialogs).toEqual([]);
    } finally {
      await tricks.remove();
    }
  });

  test("blockiert Bilder aus dem Internet, bis man sie lädt", async ({ page }) => {
    const newsletter = await copySeedMail("jonas", "newsletter-november@richter-sanitaer.test");
    try {
      await login(page);
      await page.getByText(newsletter.subject).click();
      const body = page.frameLocator('iframe[title="Inhalt der Mail"]');
      await expect(body.getByRole("heading", { name: "Herbstaktion Wärmepumpen" })).toBeVisible();
      await expect(body.locator('img[src^="https:"]')).toHaveCount(0);
      await expect(page.getByText("Bilder aus dem Internet sind blockiert.")).toBeVisible();
      await page.getByRole("button", { name: "Laden", exact: true }).click();
      await expect(body.locator('img[src^="https:"]')).not.toHaveCount(0);
    } finally {
      await newsletter.remove();
    }
  });
});

test.describe("Outlook-Mail im dunklen Design", () => {
  test.use({ colorScheme: "dark" });

  test("hält die Zeilen zusammen und dreht Schwarz auf Weiß um", async ({ page }) => {
    const outlook = await copySeedMail("jonas", "outlook-zaehler@stadtwerke-buehl.test");
    try {
      await login(page);
      await page.getByText(outlook.subject).click();
      const body = page.frameLocator('iframe[title="Inhalt der Mail"]');
      const line = body.getByText("Dafür bräuchten wir bitte bis Freitag:");
      await expect(line).toBeVisible();
      // Every line its own MsoNormal paragraph: no gap between them, as in Outlook.
      await expect(line.locator("xpath=ancestor::p")).toHaveCSS("margin-bottom", "0px");
      const signature = body.getByText("Netzservice Gewerbekunden");
      await expect(signature).toHaveCSS("color", "rgb(255, 255, 255)");
      await expect(signature).toHaveCSS("background-color", "rgb(0, 0, 0)");
    } finally {
      await outlook.remove();
    }
  });
});

test.describe("Alle Posteingänge", () => {
  test("zeigt eigene und gemeinsame Mails in einer Liste und antwortet als info@", async ({
    page,
  }) => {
    const offer = await copySeedMail("jonas", OFFER);
    const request = await copySeedMail("jonas", "anfrage-neubau@example-privat.test", {
      mailbox: "info",
    });
    try {
      await login(page);
      await page.getByRole("link", { name: /Alle Posteingänge/ }).click();
      const list = page.getByRole("list", { name: "Alle Posteingänge" });
      // Own mail and info@ mail side by side, the shared one marked.
      await expect(list.getByText(offer.subject)).toBeVisible();
      const shared = list.getByRole("link", { name: new RegExp(request.subject) });
      await expect(shared).toContainText("info@");
      await shared.click();
      await expect(page.getByRole("heading", { name: request.subject })).toBeVisible();
      await page.getByRole("link", { name: "Antworten" }).first().click();
      await expect(page.getByLabel("Von", { exact: true })).toContainText("info@");
    } finally {
      await offer.remove();
      await request.remove();
    }
  });
});

test.describe("Alle Gesendet", () => {
  test("zeigt eine aus info@ gesendete Mail mit dem Postfach und öffnet sie in info@", async ({
    page,
  }) => {
    const sent = await copySeedMail("jonas", OFFER, { mailbox: "info", role: "sent", seen: true });
    try {
      await login(page);
      const link = page.getByRole("link", { name: "Alle Gesendet" });
      // Gesendetes hat keine Ungelesenen, wie der einzelne Ordner.
      await expect(link).toHaveText("Alle Gesendet");
      await link.click();
      await expect(page).toHaveURL(/\/mail\/all\/sent/);
      await expect(link).toHaveAttribute("aria-current", "page");
      const list = page.getByRole("list", { name: "Alle Gesendet" });
      const row = list.getByRole("link", { name: new RegExp(sent.subject) });
      const badge = row.getByText("info@weber-haustechnik.test", { exact: true });
      await expect(badge).toBeVisible();
      // Die Kennzeichnung steht vor der Vorschau: gekürzt erst über 60 % der Zeile, nicht zu „inf…“.
      const share = await badge.evaluate(
        (el) => el.getBoundingClientRect().width / el.closest("a")!.getBoundingClientRect().width,
      );
      expect(share).toBeGreaterThan(0.4);
      await row.click();
      await expect(page.getByRole("heading", { name: sent.subject })).toBeVisible();
      await expect(page).toHaveURL(/account=/);
      await page.getByRole("link", { name: "Antworten" }).first().click();
      await expect(page.getByLabel("Von", { exact: true })).toContainText("info@");
    } finally {
      await sent.remove();
    }
  });

  test("die alte Adresse von Alle Posteingänge geht noch", async ({ page }) => {
    await loginAt(page, "/mail/all/inbox");
    await expect(page.getByRole("list", { name: "Alle Posteingänge" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Alle Posteingänge/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("link", { name: "Alle Gesendet" })).not.toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

test.describe("Alle Gesendet am Handy @phone", () => {
  test("über die Ordnerliste, geöffnet in info@", async ({ page }) => {
    const sent = await copySeedMail("jonas", OFFER, { mailbox: "info", role: "sent", seen: true });
    try {
      await login(page);
      await page
        .getByRole("link", { name: /jonas@/ })
        .first()
        .click();
      await expect(page.getByRole("link", { name: /^Alle Markierten/ })).toBeVisible();
      await page.getByRole("link", { name: "Alle Gesendet" }).click();
      const row = page
        .getByRole("list", { name: "Alle Gesendet" })
        .getByRole("link", { name: new RegExp(sent.subject) });
      await expect(row.getByText("info@weber-haustechnik.test", { exact: true })).toBeVisible();
      await row.click();
      await expect(page.getByRole("heading", { name: sent.subject })).toBeVisible();
      await expect(page).toHaveURL(/\/mail\/all\/sent\?.*account=/);
    } finally {
      await sent.remove();
    }
  });
});

test.describe("Alle Markierten", () => {
  test("zeigt markierte Mails aus info@ und dem eigenen Postfach, mit Postfach und Ordner", async ({
    page,
  }) => {
    const shared = await copySeedMail("jonas", OFFER, { mailbox: "info", flagged: true });
    const mine = await copySeedMail("jonas", OFFER, { flagged: true });
    try {
      await login(page);
      const link = page.getByRole("link", { name: /^Alle Markierten/ });
      // Der Zähler nennt die markierten Mails (andere Tests markieren weitere).
      await expect(link).toHaveText(/Alle Markierten\s*([2-9]|\d{2,})$/);
      await link.click();
      await expect(page).toHaveURL(/\/mail\/all\/flagged/);
      const list = page.getByRole("list", { name: "Alle Markierten" });
      await expect(list.getByText(mine.subject)).toBeVisible();
      const row = list.getByRole("link", { name: new RegExp(shared.subject) });
      await expect(row.getByText("info@weber-haustechnik.test", { exact: true })).toBeVisible();
      await expect(row.getByText("Posteingang", { exact: true })).toBeVisible();
      await row.click();
      await expect(page.getByRole("heading", { name: shared.subject })).toBeVisible();
      await page.getByRole("link", { name: "Antworten" }).first().click();
      await expect(page.getByLabel("Von", { exact: true })).toContainText("info@");
    } finally {
      await shared.remove();
      await mine.remove();
    }
  });
});

test.describe("Alle Posteingänge am Handy @phone", () => {
  test("über die Ordnerliste", async ({ page }) => {
    const subject = unique("Rückfrage Heizkreis");
    await addMail("jonas", "info", subject);
    await login(page);
    await page
      .getByRole("link", { name: /jonas@/ })
      .first()
      .click();
    await page.getByRole("link", { name: /Alle Posteingänge/ }).click();
    // A mail of info@ among the own; one just added, as the list only draws what is on the screen.
    await expect(
      page
        .getByRole("list", { name: "Alle Posteingänge" })
        .getByRole("link", { name: new RegExp(subject) })
        .getByText("info@weber-haustechnik.test", { exact: true }),
    ).toBeVisible();
  });

  test("kürzt den langen Titel, statt die Knöpfe aus dem Bild zu schieben", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAt(page, "/mail/all/inbox");
    await expect(page.getByRole("heading", { name: "Alle Posteingänge" })).toBeVisible();
    await expect(page.locator("header").getByText(/^\d+ ungelesen$/)).toBeAttached();
    await expect(page.getByRole("button", { name: "Auswählen" })).toBeInViewport({ ratio: 1 });
  });
});

test("schließt die offene Mail über den Knopf in der Leiste", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
  await page.keyboard.press("j");
  await expect(page).toHaveURL(/email=/);
  await page.getByRole("main").getByRole("button", { name: "Schließen", exact: true }).click();
  await expect(page).not.toHaveURL(/email=/);
  await expect(page.getByText("Wählen Sie links eine Mail aus")).toBeVisible();
});

test("Leiste über einer einzelnen Mail: in schmalen Fenstern verdeckt „Antworten“ nichts", async ({
  page,
}) => {
  await page.addInitScript(() =>
    window.localStorage.setItem("kontext.mail.conversation", "single"),
  );
  await login(page);
  await openInquiry(page);
  const main = page.getByRole("main");
  const assign = main.getByRole("button", { name: "Zuweisen", exact: true });
  await expect(main.getByRole("link", { name: "Antworten", exact: true })).toBeVisible();
  // Mit Seitenleiste (ab 1024 px) und ohne: je die schmalste Leiste.
  for (const width of [1024, 768]) {
    await page.setViewportSize({ width, height: 900 });
    // Nur prüfen, ob ein Klick ankäme; verdeckt ein anderer Knopf die Mitte, schlägt es fehl.
    await assign.click({ trial: true, timeout: 5_000 });
    await main.getByRole("button", { name: /^Markier/ }).click({ trial: true, timeout: 5_000 });
  }
});

test.describe("Tastaturkürzel", () => {
  test("j, k, c, ? und Esc in der Mail", async ({ page }) => {
    await login(page);
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
    await page.keyboard.press("j");
    await expect(page).toHaveURL(/email=/);
    const opened = new URL(page.url()).searchParams.get("email");
    await page.keyboard.press("j");
    await expect.poll(() => new URL(page.url()).searchParams.get("email")).not.toBe(opened);
    await page.keyboard.press("k");
    await expect.poll(() => new URL(page.url()).searchParams.get("email")).toBe(opened);
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/email=/);
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Tastaturkürzel" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("c");
    await expect(page.getByRole("form", { name: "Neue Mail" })).toBeVisible();
    // Typing in the composer is not a shortcut.
    await page.getByLabel("Betreff").fill("jkc?");
    await expect(page.getByLabel("Betreff")).toHaveValue("jkc?");
  });

  test("zeigt die Tastaturkürzel auch über den Knopf in der Leiste", async ({ page }) => {
    await login(page);
    await page.getByRole("button", { name: "Tastaturkürzel anzeigen" }).click();
    const dialog = page.getByRole("dialog", { name: "Tastaturkürzel" });
    await expect(dialog).toContainText("Spam / kein Spam");
  });

  test("2 öffnet den Kalender, m den Monat", async ({ page }) => {
    await login(page);
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
    await page.keyboard.press("2");
    await expect(page.getByText(/KW \d+/)).toBeVisible();
    await page.keyboard.press("m");
    await expect(page.getByRole("link", { name: "Monat" })).toHaveAttribute("aria-current", "page");
  });
});

test.describe("Breiter Bildschirm", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1700, height: 1000 });
    await login(page);
  });

  test("zeigt neben der Mail, mit wem sie ist", async ({ page }) => {
    const offer = await copySeedMail("jonas", OFFER);
    try {
      await page.reload();
      await page.getByRole("list", { name: "Posteingang" }).getByText(offer.subject).click();
      const panel = page.getByRole("complementary", { name: "Zu Petra Keller" });
      await expect(panel).toContainText("Keller Elektro GmbH");
      await expect(panel.getByRole("link", { name: "Kontakt öffnen" })).toBeVisible();
      await panel.getByRole("link", { name: "Mail" }).click();
      await expect(page.getByRole("combobox", { name: "An" })).toBeVisible();
      await expect(page.getByRole("form", { name: "Neue Mail" })).toContainText("Petra Keller");
    } finally {
      await offer.remove();
    }
  });

  test("speichert einen Absender mit einem Klick als Kontakt", async ({ page }) => {
    // A mail of its own: the seed's mails are moved around by other tests.
    const subject = unique("Rückfrage Angebot");
    await addMail("jonas", "jonas", subject);
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    const panel = page.getByRole("complementary", { name: "Zu Erika Test" });
    await panel.getByRole("button", { name: "Als Kontakt speichern" }).click();
    await expect(page.getByRole("status")).toHaveText("Erika Test ist jetzt in den Kontakten");
    await expect(panel.getByRole("link", { name: "Kontakt öffnen" })).toBeVisible();
  });
});

test.describe("Speicherplatz", () => {
  test("zeigt am Avatar und im Menü, wie voll das Postfach ist", async ({ page }) => {
    await login(page);
    // The seed gives every user 5 GB (dev/seed.ts).
    const avatar = page.getByRole("navigation", { name: "Apps" }).getByRole("button", {
      name: address("jonas"),
    });
    // In the tooltip on hover (components/ui/tooltip.tsx), no longer a native title.
    await avatar.hover();
    await expect(page.getByRole("tooltip")).toHaveText(/von 5 GB belegt \(\d+ %\)/);
    await avatar.click();
    await expect(page.getByRole("menu")).toContainText(/von 5 GB belegt/);
  });
});

test.describe("Suche", () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
  });

  const searchFor = async (page: Page, text: string) => {
    const box = page.getByRole("combobox", { name: "Suchen" });
    await box.fill(text);
    await box.press("Enter");
    return page.getByRole("list", { name: "Suche" });
  };

  test("findet in allen Ordnern und Postfächern, auch die Mehrzahl", async ({ page }) => {
    const results = await searchFor(page, "angebote");
    await oldestFirst(page);
    await expect(page).toHaveURL(/\/mail\/all\/search\?q=angebote/);
    await expect(results.getByText("Angebot Wartungsvertrag 2027")).toBeVisible();
    // From the folder Kunden/Hoffmann and from info@, each named.
    await expect(results.getByRole("link", { name: /Badsanierung Obergeschoss/ })).toContainText(
      "Hoffmann",
    );
    await expect(results.getByRole("link", { name: /Anfrage Wärmepumpe Neubau/ })).toContainText(
      "info@",
    );
    await expect(results.locator("mark").first()).toHaveText(/angebot/i);
    await expect(page.getByText(/\d+ Treffer/)).toBeVisible();

    // A hit from info@ opens in its mailbox.
    await results.getByText("Anfrage Wärmepumpe Neubau").click();
    await expect(page.getByRole("heading", { name: "Anfrage Wärmepumpe Neubau" })).toBeVisible();
    await expect(page).toHaveURL(/account=/);
  });

  test("versteht Operatoren und Chips", async ({ page }) => {
    let results = await searchFor(page, "von:keller hat:anhang");
    await oldestFirst(page);
    await expect(results.getByText("Angebot Wartungsvertrag 2027")).toBeVisible();
    await expect(results.getByText("Rechnung 2026-117", { exact: true })).toBeVisible();
    await expect(results.getByText("Heizung macht Geräusche – Termin möglich?")).toHaveCount(0);

    results = await searchFor(page, "von:keller in:rechnung@");
    await expect(results.getByText("Rechnung 2026-117", { exact: true })).toBeVisible();
    await expect(results.getByText("Angebot Wartungsvertrag 2027")).toHaveCount(0);

    results = await searchFor(page, "angebot");
    await expect(results.getByText("Re: Badsanierung Obergeschoss")).toBeVisible();
    await page.getByRole("button", { name: "Mit Anhang" }).click();
    await expect(page).toHaveURL(/hat%3Aanhang|hat:anhang/);
    await expect(results.getByText("Angebot Wartungsvertrag 2027")).toBeVisible();
    await expect(results.getByText("Re: Badsanierung Obergeschoss")).toHaveCount(0);
  });

  test("schlägt Kontakte vor und sucht mit / ", async ({ page }) => {
    await page.keyboard.press("/");
    const box = page.getByRole("combobox", { name: "Suchen" });
    await expect(box).toBeFocused();
    await page.keyboard.type("von:hoff");
    await page.getByRole("option", { name: /Markus Hoffmann/ }).click();
    await expect(box).toHaveValue(/^von:m\.hoffmann@schreinerei-hoffmann\.test $/);
    await box.press("Enter");
    await expect(
      page.getByRole("list", { name: "Suche" }).getByText("Re: Badsanierung Obergeschoss"),
    ).toBeVisible();
    // The search is remembered and offered again in an empty box.
    await box.fill("");
    await box.focus();
    await expect(page.getByRole("option", { name: /von:m\.hoffmann/ })).toBeVisible();
  });

  test("sagt, wenn nichts gefunden wurde", async ({ page }) => {
    const results = page.getByText(/Nichts gefunden/);
    await searchFor(page, "xylophonunterricht");
    await expect(results).toBeVisible();
  });
});

test.describe("Suche am Handy @phone", () => {
  test("Suchen und Treffer öffnen", async ({ page }) => {
    await login(page);
    const box = page.getByRole("combobox", { name: "Suchen" });
    await box.fill("wärmepumpe");
    await box.press("Enter");
    const results = page.getByRole("list", { name: "Suche" });
    await results.getByText("Anfrage Wärmepumpe Neubau").click();
    await expect(page.getByRole("heading", { name: "Anfrage Wärmepumpe Neubau" })).toBeVisible();
  });
});

test.describe("Benachrichtigungen", () => {
  const bell = (page: Page) =>
    page
      .getByRole("navigation", { name: "Apps" })
      .getByRole("button", { name: /Benachrichtigungen/ });

  test("zeigt neue Mails, öffnet sie und merkt sich, was gesehen ist", async ({ page }) => {
    const subject = unique("Rückruf erbeten");
    await deliverMail({
      from: "c.sommer@example-privat.test",
      fromName: "Claudia Sommer",
      to: address("jonas"),
      subject,
      body: "Bitte rufen Sie mich zurück.",
    });
    await login(page);
    await expect(bell(page)).toHaveAccessibleName(/Benachrichtigungen, \d+ neu/);
    await bell(page).click();
    const panel = page.getByRole("dialog", { name: "Benachrichtigungen" });
    await expect(panel.getByRole("heading", { name: "Neue Mails" })).toBeVisible();
    await panel.getByRole("link", { name: new RegExp(subject) }).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    // Opened once, nothing is new any more.
    await expect(bell(page)).toHaveAccessibleName("Benachrichtigungen");
  });

  test("schaltet Benachrichtigungen auf diesem Gerät ein", async ({ page }) => {
    await page.context().grantPermissions(["notifications"]);
    await login(page);
    await bell(page).click();
    const device = page.getByRole("switch", { name: "Auf diesem Gerät benachrichtigen" });
    await expect(device).toHaveAttribute("aria-checked", "false");
    await device.click();
    await expect(device).toHaveAttribute("aria-checked", "true");
    await page.reload();
    await bell(page).click();
    await expect(device).toHaveAttribute("aria-checked", "true");
  });

  test("schaltet sie am Handy in den Einstellungen ein @phone", async ({ page }) => {
    await page.context().grantPermissions(["notifications"]);
    await loginAt(page, "/settings?section=appearance");
    const device = page.getByRole("switch", { name: "Auf diesem Gerät benachrichtigen" });
    await device.click();
    await expect(device).toHaveAttribute("aria-checked", "true");
  });

  test("bietet Benachrichtigungen oben in der Liste an und schaltet sie ein", async ({ page }) => {
    await page.context().grantPermissions(["notifications"]);
    await login(page, "jonas", { offers: true });
    const offer = page.getByRole("region", { name: "Benachrichtigungen auf diesem Gerät" });
    await offer.getByRole("button", { name: "Einschalten" }).click();
    await expect(offer).toBeHidden();
    await bell(page).click();
    await expect(
      page.getByRole("switch", { name: "Auf diesem Gerät benachrichtigen" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  test("fragt nach „Später“ noch einmal nach einer Woche, dann nicht mehr", async ({ page }) => {
    await login(page, "jonas", { offers: true });
    const offer = page.getByRole("region", { name: "Benachrichtigungen auf diesem Gerät" });
    await offer.getByRole("button", { name: "Später" }).click();
    await expect(offer).toBeHidden();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Posteingang" })).toBeVisible();
    await expect(offer).toBeHidden();

    // A week on: the last time, so its button says no for good.
    await page.evaluate(() => {
      const key = "kontext.notifications.offer.push";
      const postponed = JSON.parse(window.localStorage.getItem(key)!);
      const weekAgo = Date.now() - 7 * 86_400_000;
      window.localStorage.setItem(key, JSON.stringify({ ...postponed, at: weekAgo }));
    });
    await page.reload();
    await offer.getByRole("button", { name: "Nein, danke" }).click();
    await expect(offer).toBeHidden();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Posteingang" })).toBeVisible();
    await expect(offer).toBeHidden();
  });

  test("bietet sie am Handy über der Liste an @phone", async ({ page }) => {
    await page.context().grantPermissions(["notifications"]);
    await login(page, "jonas", { offers: true });
    const offer = page.getByRole("region", { name: "Benachrichtigungen auf diesem Gerät" });
    await offer.getByRole("button", { name: "Einschalten" }).click();
    await expect(offer).toBeHidden();
    await page.goto("/settings?section=appearance");
    await expect(
      page.getByRole("switch", { name: "Auf diesem Gerät benachrichtigen" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  test("bietet am Handy erst die Installation an, dann die Benachrichtigungen @phone", async ({
    page,
  }) => {
    await login(page, "jonas", { offers: true });
    const push = page.getByRole("region", { name: "Benachrichtigungen auf diesem Gerät" });
    await expect(push).toBeVisible();
    // Chromium on Android offers its install dialog; headless Chromium does not, so it is played.
    await page.evaluate(() => {
      const offered = Object.assign(new Event("beforeinstallprompt"), {
        prompt: async () => undefined,
        userChoice: Promise.resolve({ outcome: "accepted" }),
      });
      window.dispatchEvent(offered);
    });
    const install = page.getByRole("region", { name: "Kontext als App aufs Handy" });
    await expect(push).toBeHidden();
    await install.getByRole("button", { name: "Installieren" }).click();
    await expect(install).toBeHidden();
    await expect(push).toBeVisible();
  });

  test.describe("auf dem iPhone", () => {
    test.use({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    });

    test("erklärt, wie Kontext auf den Home-Bildschirm kommt @phone", async ({ page }) => {
      await login(page, "jonas", { offers: true });
      const install = page.getByRole("region", { name: "Kontext als App aufs Handy" });
      await expect(install.getByRole("listitem")).toHaveText([
        /In Safari auf „Teilen“ tippen.*Lange auf die Adresszeile tippen/,
        "„Zum Home-Bildschirm“ wählen",
        "Kontext dann über das Symbol auf dem Home-Bildschirm öffnen",
      ]);
      await expect(install.getByRole("button", { name: "Installieren" })).toHaveCount(0);
      await install.getByRole("button", { name: "Später" }).click();
      await expect(install).toBeHidden();
    });
  });

  test("zeigt Anna die Einladung, die auf ihre Antwort wartet", async ({ page, browser }) => {
    test.setTimeout(90_000);
    const title = unique("Aufmaß Bad");
    const day = berlinDay(2);
    await loginAt(page, `/calendar?date=${day}&event=new&start=${day}T09:00`);
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Titel").fill(title);
    await addAttendees(dialog, address("anna"));
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("status")).toHaveText("Einladungen werden verschickt");

    const anna = await (
      await browser.newContext({ locale: "de-DE", timezoneId: "Europe/Berlin" })
    ).newPage();
    await login(anna, "anna");
    // Delivery to Anna's calendar runs in the background on the server; push brings it.
    await expect(bell(anna)).toHaveAccessibleName(/\d+ neu/, { timeout: 30_000 });
    await bell(anna).click();
    const panel = anna.getByRole("dialog", { name: "Benachrichtigungen" });
    await expect(panel).toContainText("Einladungen");
    // The invitation itself; the invitation mail Stalwart sent is listed under the new mails.
    await panel.getByRole("link", { name: new RegExp(`^${title}`) }).click();
    await expect(anna.getByRole("button", { name: "Zusagen" })).toBeVisible();
  });
});
