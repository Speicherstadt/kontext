/**
 * Mehrere Signaturen (#664): in den Einstellungen anlegen, je Adresse einen Standard für neue Mails
 * und einen für Antworten, beim Schreiben eine andere wählen; dazu mehrere Vorlagen der Firma.
 */
import { expect, type Page, test } from "@playwright/test";
import { updateIdentity } from "../src/jmap/settings";
import { BOOK_FILE, changeSignatureBook, type SendCalls } from "../src/jmap/signature-book";
import type { Identity } from "../src/jmap/types";
import { type SignatureBook, withSignature } from "../src/lib/signature-book";
import { autosaveDue } from "./autosave";
import {
  addMail,
  address,
  choose,
  discardWritten,
  findMails,
  inboxMails,
  jmapAs,
  login,
  loginAt,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";
import { giveKey, PASSPHRASE } from "./pgp-key";

const LONG = "Jonas Weber, Geschäftsführer der Weber Haustechnik";
const TEAM = "Ihr Team aus der Zentrale";
const SHORT = {
  id: "e2e-kurz",
  name: "Kurz",
  html: "<p>Gruß, J. Weber</p>",
  text: "Gruß, J. Weber",
};

const CORE = "urn:ietf:params:jmap:core";
const SUBMISSION = [CORE, "urn:ietf:params:jmap:submission"];

const identitiesOf = async (user: string) => {
  const accountId = await personalAccountId(user);
  return (await jmapAs(user).call<{ list: Identity[] }>("Identity/get", { accountId }, SUBMISSION))
    .list;
};

/** Je Adresse die Signatur, die übrigen leer; keine weiteren Signaturen. */
const reset = async (user: string, signatures: Record<string, string> = {}) => {
  const client = jmapAs(user);
  const accountId = await personalAccountId(user);
  for (const { id, email } of await identitiesOf(user)) {
    const text = signatures[email] ?? "";
    const htmlSignature = text && `<p>${text}</p>`;
    await updateIdentity(client, accountId, id, { htmlSignature, textSignature: text });
  }
  const files = [CORE, "urn:ietf:params:jmap:filenode"];
  const { ids } = await client.call<{ ids: string[] }>(
    "FileNode/query",
    { accountId, filter: { name: BOOK_FILE } },
    files,
  );
  await client.call("FileNode/set", { accountId, destroy: ids }, files);
};

const change = async (user: string, edit: (book: SignatureBook) => SignatureBook) =>
  changeSignatureBook(jmapAs(user).request as SendCalls, await personalAccountId(user), edit);

const bodyOf = (page: Page) => page.getByRole("textbox", { name: "Ihre Nachricht …" });
const more = (page: Page) => page.getByRole("region", { name: "Weitere Signaturen" });
const cardOf = (page: Page, user: string) => page.getByRole("region", { name: address(user) });
const said = (page: Page, text: string | RegExp) =>
  expect(page.getByRole("status").filter({ hasText: text }).last()).toBeVisible();

const pick = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Signatur wählen" }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
};

const write = async (page: Page, subject: string) => {
  await page.getByRole("link", { name: "Neue Mail" }).first().click();
  await page.getByRole("combobox", { name: "An", exact: true }).fill(address("anna"));
  await page.keyboard.press("Enter");
  await page.getByLabel("Betreff").fill(subject);
  await expect(bodyOf(page)).toContainText(LONG);
  await bodyOf(page).locator("p").first().click();
  await page.keyboard.type("Wir kommen am Montag.");
};

test.beforeEach(() => reset("jonas", { [address("jonas")]: LONG, [address("info")]: TEAM }));
test.afterEach(() => reset("jonas"));

test("in den Einstellungen anlegen und für Antworten zum Standard machen", async ({ page }) => {
  const subject = unique("Frage zur Dusche");
  await addMail("jonas", "jonas", subject);
  try {
    await loginAt(page, "/settings?section=signature");
    const own = cardOf(page, "jonas");
    await expect(own.getByRole("textbox", { name: /^Signatur / })).toContainText(LONG);
    await expect(own.getByRole("combobox")).toHaveCount(0);

    await more(page).getByRole("button", { name: "Neue Signatur" }).click();
    await more(page).getByLabel("Name der Signatur").fill("Kurz");
    await more(page).getByRole("textbox", { name: "Text der Signatur" }).click();
    await page.keyboard.type("Gruß, J. Weber");
    await more(page).getByRole("button", { name: "Speichern" }).click();
    await said(page, "Signatur gespeichert");
    await expect(more(page).getByRole("list")).toContainText("Gruß, J. Weber");

    await choose(own.getByLabel("Signatur für Antworten und Weiterleitungen"), "Kurz");
    await own.getByRole("button", { name: "Speichern" }).click();
    await said(page, /^Gespeichert/);
    await page.reload();
    await expect(more(page)).toContainText(`Standard für ${address("jonas")}`);

    await page.goto("/mail");
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await page
      .getByRole("link", { name: /^Antworten/ })
      .first()
      .click();
    await expect(bodyOf(page)).toHaveText(/Gruß, J\. Weber.*Eine Mail nur/s);
    await expect(bodyOf(page)).not.toContainText(LONG);
    await page.getByRole("button", { name: "Verwerfen" }).click();
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await expect(bodyOf(page)).toContainText(LONG);
    await page.getByRole("button", { name: "Verwerfen" }).click();
  } finally {
    await removeMails("jonas", "jonas", [subject]);
  }
});

test("eine andere wird Standard für neue Mails, die bisherige bleibt in der Liste", async ({
  page,
}) => {
  await change("jonas", (book) => withSignature(book, SHORT));
  await loginAt(page, "/settings?section=signature");
  const own = cardOf(page, "jonas");
  await choose(own.getByLabel("Signatur für neue Mails"), "Kurz");
  await own.getByRole("button", { name: "Speichern" }).click();
  await said(page, "Die bisherige steht jetzt unter „Weitere Signaturen“");
  await expect(more(page).getByRole("listitem")).toHaveCount(2);
  const saved = async () =>
    (await identitiesOf("jonas")).find(({ email }) => email === address("jonas"))?.htmlSignature;
  // Auch andere Programme sehen sie: Sie steht in der Identität.
  expect(await saved()).toBe(SHORT.html);

  await more(page).getByRole("button", { name: "Kurz bearbeiten" }).click();
  await more(page).getByRole("textbox", { name: "Text der Signatur" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" (mobil)");
  await more(page).getByRole("button", { name: "Speichern" }).click();
  await expect.poll(saved).toBe("<p>Gruß, J. Weber (mobil)</p>");

  await more(page).getByRole("button", { name: "Kurz löschen" }).click();
  const question = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(question).toContainText(address("jonas"));
  await question.getByRole("button", { name: "Löschen" }).click();
  await expect.poll(saved).toBe("");
  await expect(more(page).getByRole("listitem")).toHaveCount(1);
});

test("beim Schreiben wählen: bleibt im Entwurf und beim Absenderwechsel, kommt so an", async ({
  page,
}) => {
  const subject = unique("Montag um acht");
  await change("jonas", (book) => withSignature(book, SHORT));
  try {
    await login(page);
    await write(page, subject);
    await pick(page, "Kurz");
    await expect(bodyOf(page)).toBeFocused();
    await expect(bodyOf(page)).toHaveText(/Wir kommen am Montag\..*Gruß, J\. Weber/s);
    await expect(bodyOf(page)).not.toContainText(LONG);
    await page.getByRole("button", { name: "Als Entwurf speichern" }).click();
    await said(page, "Entwurf gespeichert");
    await page
      .getByRole("link", { name: /Entwürfe/ })
      .first()
      .click();
    await page.getByRole("list", { name: "Entwürfe" }).getByText(subject).click();
    await expect(bodyOf(page).getByText(SHORT.text)).toHaveCount(1);
    await page.getByRole("button", { name: "Signatur wählen" }).click();
    await expect(page.getByRole("menuitemradio", { name: "Kurz" })).toBeChecked();
    await page.keyboard.press("Escape");

    await page.getByLabel("Von", { exact: true }).click();
    await page.getByRole("option").filter({ hasText: "info@" }).first().click();
    await expect(page.getByLabel("Von", { exact: true })).toContainText("info@");
    await expect(bodyOf(page).getByText(SHORT.text)).toHaveCount(1);
    await expect(bodyOf(page)).not.toContainText(TEAM);
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await said(page, "Mail gesendet");
    await expect
      .poll(async () => (await inboxMails("anna")).some((mail) => mail.subject === subject))
      .toBe(true);
  } finally {
    for (const mailbox of ["info", "jonas"]) await removeMails("jonas", mailbox, [subject]);
    await removeMails("anna", "anna", [subject]);
  }
});

test("mit der Tastatur „Keine“, und eine unberührte Antwort wird kein Entwurf", async ({
  page,
}) => {
  const subject = unique("Rückfrage Therme");
  await change("jonas", (book) => ({
    ...withSignature(book, SHORT),
    defaults: { [address("jonas")]: { reply: SHORT.id } },
  }));
  await addMail("jonas", "jonas", subject);
  try {
    await login(page);
    // Vor dem Öffnen der Mail: In ihren Rahmen kommt die Uhr nicht, während er lädt.
    await page.clock.install();
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    const answer = async () => {
      await page
        .getByRole("link", { name: /^Antworten/ })
        .first()
        .click();
      await expect(bodyOf(page)).toContainText(SHORT.text);
    };
    // Schon die Anfrage zählt: Ein Entwurf käme sonst vielleicht erst nach dem Nachsehen an.
    const saved: string[] = [];
    page.on("request", (request) => {
      const body = request.postData() ?? "";
      if (/"Email\/set"/.test(body) && /"create"/.test(body)) saved.push(body);
    });
    await answer();
    // Länger, als das automatische Speichern wartet.
    await autosaveDue(page);
    expect(saved).toEqual([]);
    expect(await findMails("jonas", "jonas", [`Re: ${subject}`])).toHaveLength(0);
    // Ohne Rückfrage: Auch der eigene Standard für Antworten ist nichts Geschriebenes.
    await page.getByRole("button", { name: "Verwerfen" }).click();
    await expect(bodyOf(page)).toHaveCount(0);
    await answer();
    await page.getByRole("button", { name: "Signatur wählen" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitemradio").first()).toBeFocused();
    await page.keyboard.type("Keine");
    await expect(page.getByRole("menuitemradio", { name: "Keine" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(bodyOf(page)).not.toContainText(SHORT.text);
    await expect(bodyOf(page)).toContainText("Eine Mail nur für diesen Test.");
    await discardWritten(page);
  } finally {
    await removeMails("jonas", "jonas", [subject, `Re: ${subject}`]);
  }
});

test("vertraulich gesendet kommt die gewählte an, nicht der Standard", async ({ page }) => {
  await change("jonas", (book) => withSignature(book, SHORT));
  const sealed = "Vertrauliche Nachricht";
  try {
    await login(page);
    await giveKey(page, "jonas");
    await page.goto("/compose");
    await page.getByRole("combobox", { name: "An", exact: true }).fill(address("jonas"));
    await page.keyboard.press("Enter");
    await page.getByLabel("Betreff").fill(unique("Zählerstand"));
    await expect(bodyOf(page)).toContainText(LONG);
    await bodyOf(page).locator("p").first().click();
    await page.keyboard.type("Der Zähler steht auf 4711.");
    await page.getByRole("button", { name: "Vertraulich senden" }).click();
    await said(page, "Verschlüsselt und unterschrieben");
    await pick(page, "Kurz");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    const unlock = page.getByRole("dialog", { name: "Entsperren" });
    await unlock.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await unlock.getByRole("button", { name: "Entsperren" }).click();
    await said(page, "Mail gesendet");
    await page.goto("/mail");
    await page
      .getByRole("list", { name: "Posteingang" })
      .getByRole("link", { name: new RegExp(sealed) })
      .first()
      .click();
    await page.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await page.getByRole("button", { name: "Entsperren" }).click();
    const mail = page.frameLocator("iframe[title='Inhalt der Mail']");
    await expect(mail.getByText(SHORT.text)).toBeVisible();
    await expect(mail.getByText(LONG)).toHaveCount(0);
  } finally {
    await removeMails("jonas", "jonas", [sealed]);
  }
});

test("am Handy eine andere wählen @phone", async ({ page }) => {
  await change("jonas", (book) => withSignature(book, SHORT));
  await login(page);
  await write(page, unique("Unterwegs"));
  await pick(page, "Kurz");
  await expect(bodyOf(page)).toContainText(SHORT.text);
  await expect(bodyOf(page)).not.toContainText(LONG);
  await page.goto("/settings?section=signature");
  await expect(more(page).getByRole("button", { name: "Kurz duplizieren" })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(width).toBeLessThanOrEqual(0);
});

test("mehrere Vorlagen der Firma; „Für alle übernehmen“ löscht keine eigene", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  await reset("sandra", { [address("sandra")]: "Von Hand: S. Klein" });
  await login(page);
  try {
    await page.goto("/settings?section=company-signature");
    await page.getByRole("textbox", { name: "Firmen-Signatur" }).click();
    await page.keyboard.type("[Name], Weber Haustechnik");
    await page.getByRole("button", { name: "Weitere Vorlage" }).click();
    await page.getByLabel("Name der Signatur").fill("Für Antworten");
    await page.getByRole("textbox", { name: "Text der Signatur" }).click();
    await page.keyboard.type("Freundliche Grüße, [Name]");
    await page
      .getByRole("form", { name: "Neue Signatur" })
      .getByRole("button", { name: "Speichern" })
      .click();
    await expect(page.getByRole("list", { name: "Vorlagen" }).getByRole("listitem")).toHaveCount(2);
    await choose(page.getByLabel("Signatur für Antworten und Weiterleitungen"), "Für Antworten");
    await said(page, /^Gespeichert/);
    await page.getByRole("button", { name: "Für alle übernehmen" }).click();
    await page.getByRole("button", { name: "Ja, weiter" }).click();
    await said(page, "übernommen");

    const sandra = await (await browser.newContext()).newPage();
    await loginAt(sandra, "/settings?section=signature", "sandra");
    await expect(more(sandra)).toContainText("Von Hand: S. Klein");
    const card = cardOf(sandra, "sandra");
    await expect(card.getByLabel("Signatur für neue Mails")).toContainText("Firmen-Signatur");
    await expect(card.getByLabel("Signatur für Antworten")).toContainText("Für Antworten");
    await sandra.goto("/mail");
    await sandra.getByRole("link", { name: "Neue Mail" }).first().click();
    await expect(bodyOf(sandra)).toContainText("Sandra Klein, Weber Haustechnik");
    await pick(sandra, "Für Antworten");
    await expect(bodyOf(sandra)).toContainText("Freundliche Grüße, Sandra Klein");
    await sandra.context().close();
  } finally {
    await page.request.put("/api/company/signature", {
      data: { html: "", text: "", name: "", more: [], reply: null, apply: true },
    });
    for (const user of ["sandra", "anna", "max"]) await reset(user);
  }
});
