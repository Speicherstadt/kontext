/**
 * Eine fertige Signatur aus einem anderen Mailprogramm (#653): HTML-Quelltext einfügen, das Logo
 * hochladen, und beim Empfänger kommt an, was die Vorschau zeigt; das Logo als eingebetteter Teil
 * (cid:, RFC 2392), auch aus einem wieder geöffneten Entwurf und in einer Antwort.
 */
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { updateIdentity } from "../src/jmap/settings";
import type { Identity } from "../src/jmap/types";
import {
  address,
  jmapAs,
  loginAt,
  mailboxWithRole,
  mailsWithSubject,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";

/** Ein Bild, viel breiter als das Logo gezeigt wird: Kontext verkleinert es. */
const LOGO = readFileSync("docs/screenshots/deputy.png");

const SOURCE = `<!-- Signatur -->
<table role="presentation" cellspacing="0" cellpadding="0" width="480" style="width:480px;border-collapse:collapse;font-family:Georgia,serif;font-size:13px;">
  <tbody>
    <tr>
      <td width="132" valign="middle" style="width:132px;padding:0 16px 0 0;">
        <a href="https://weber-haustechnik.test/"><img src="cid:A72D83E7?targetId=DSWI%402454" alt="Weber Logo" width="132" style="width:132px;height:auto;"></a>
      </td>
      <td valign="top" style="padding:0;">
        <strong style="color:#007FA3;">[Name]</strong><br>
        Direkt: <a href="tel:[Telefon]">[Telefon]</a><br>
        Weber Haustechnik GmbH<script>window.hacked = true</script>
      </td>
    </tr>
  </tbody>
</table>`;

const identitiesOf = async (user: string) => {
  const { list } = await jmapAs(user).call<{ list: Identity[] }>(
    "Identity/get",
    { accountId: await personalAccountId(user) },
    ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail", "urn:ietf:params:jmap:submission"],
  );
  return list;
};

/** Leer für die anderen Tests. */
const withoutSignature = async (user: string) => {
  const accountId = await personalAccountId(user);
  for (const { id } of await identitiesOf(user))
    await updateIdentity(jmapAs(user), accountId, id, { htmlSignature: "", textSignature: "" });
};

type Received = {
  bodyStructure: unknown;
  htmlBody: { partId: string }[];
  textBody: { partId: string }[];
  attachments: { cid: string | null; disposition: string | null; type: string; size: number }[];
  bodyValues: Record<string, { value: string }>;
};

const receivedBy = async (user: string, subject: string): Promise<Received | null> => {
  const [mail] = await mailsWithSubject<Received>(
    jmapAs(user),
    await personalAccountId(user),
    [subject],
    ["bodyStructure", "htmlBody", "textBody", "attachments", "bodyValues"],
    { get: { fetchAllBodyValues: true } },
  );
  return mail ?? null;
};

/** Fügt den Quelltext ein und setzt das Logo, das ihm fehlt, an seinem Platzhalter ein. */
const pasteSource = async (page: Page, source: string) => {
  await page.getByRole("button", { name: "HTML", exact: true }).first().click();
  await page
    .getByRole("textbox", { name: /HTML-Quelltext/ })
    .first()
    .fill(source);
  await page.getByRole("button", { name: "Weber Logo einfügen" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Datei wählen …" }).click();
  await (await chooser).setFiles({ name: "logo.png", mimeType: "image/png", buffer: LOGO });
  await expect(page.getByRole("button", { name: "Weber Logo ersetzen" })).toBeVisible();
};

/** Legt das Logo in die Zwischenablage, wie „Bild kopieren“ es tut. */
const copyLogo = async (page: Page) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const blob = new Blob([bytes], { type: "image/png" });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  }, LOGO.toString("base64"));
};

/** Eine Mail an Max, deren Signatur das Logo als eingebetteten Teil trägt. */
const importMail = async (subject: string) => {
  const client = jmapAs("max");
  const accountId = await personalAccountId("max");
  const inbox = await mailboxWithRole(client, accountId, "inbox");
  const raw = [
    `From: Anna Weber <${address("anna")}>`,
    `To: ${address("max")}`,
    `Subject: ${subject}`,
    `Message-ID: <${crypto.randomUUID()}@weber-haustechnik.test>`,
    "MIME-Version: 1.0",
    "Content-Type: multipart/related; boundary=related",
    "",
    "--related",
    "Content-Type: text/html; charset=utf-8",
    "",
    SOURCE.replace(/cid:[^"]+/, "cid:logo@weber-haustechnik.test"),
    "--related",
    "Content-Type: image/png; name=logo.png",
    "Content-Disposition: inline; filename=logo.png",
    "Content-ID: <logo@weber-haustechnik.test>",
    "Content-Transfer-Encoding: base64",
    "",
    LOGO.toString("base64").replace(/.{76}/g, "$&\r\n"),
    "--related--",
    "",
  ].join("\r\n");
  const { blobId } = await client.upload(accountId, raw, "message/rfc822");
  await client.call("Email/import", {
    accountId,
    emails: { e: { blobId, mailboxIds: { [inbox]: true }, keywords: { $seen: true } } },
  });
};

const shownWidth = (page: Page, frame: string) =>
  page
    .locator(frame)
    .locator("img")
    .first()
    .evaluate((img: HTMLImageElement) => (img.naturalWidth ? img.width : 0));

const compose = async (page: Page, subject: string) => {
  await page.goto("/mail");
  await page.getByRole("link", { name: "Neue Mail" }).first().click();
  await page.getByRole("combobox", { name: "An" }).fill(address("anna"));
  await page.keyboard.press("Enter");
  await page.getByLabel("Betreff").fill(subject);
  const body = page.getByRole("textbox", { name: "Ihre Nachricht …" });
  await body.locator("p").first().click();
  await page.keyboard.type("Guten Tag,");
  return body;
};

const expectSignature = (mail: Received) => {
  const html = mail.bodyValues[mail.htmlBody[0]!.partId]!.value;
  expect(html).toContain("font-family:Georgia,serif");
  expect(html).toContain(
    '<td width="132" valign="middle" style="width:132px;padding:0 16px 0 0;">',
  );
  expect(html).not.toMatch(/data:image|hacked/);
  const logo = mail.attachments.find((part) => part.type === "image/png");
  expect(logo?.disposition).toBe("inline");
  expect(html).toContain(`src="cid:${logo!.cid!.replace(/^<|>$/g, "")}"`);
  expect(logo!.size).toBeLessThan(LOGO.length);
  expect(JSON.stringify(mail.bodyStructure)).toContain("multipart/related");
  return html;
};

test.describe("Signatur als HTML", () => {
  test.afterEach(async () => {
    await withoutSignature("max");
  });

  test("eigene Signatur mit Logo: Vorschau, Entwurf, Versand und Antwort", async ({ page }) => {
    test.setTimeout(90_000);
    await loginAt(page, "/settings?section=signature", "max");
    await pasteSource(page, SOURCE.replace("[Name]", "Max Becker").replaceAll("[Telefon]", "4711"));
    const preview = "section[aria-label='Vorschau']";
    await expect.poll(() => shownWidth(page, preview)).toBe(132);
    await page.getByRole("button", { name: "Speichern" }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();

    // Wieder geöffnet steht der Quelltext da, das Bild darin mit seinem Namen.
    await page.reload();
    await expect(page.getByRole("textbox", { name: /HTML-Quelltext/ }).first()).toHaveValue(
      /src="bild-1" alt="Weber Logo"/,
    );

    const subject = unique("HTML-Signatur");
    const body = await compose(page, subject);
    await expect.poll(() => shownWidth(page, ".signature-block")).toBe(132);
    await page.getByRole("button", { name: "Als Entwurf speichern" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Entwurf gespeichert" })).toBeVisible();
    await page.getByRole("link", { name: /Entwürfe/ }).click();
    await page.getByRole("list", { name: "Entwürfe" }).getByText(subject).click();
    await expect.poll(() => shownWidth(page, ".signature-block")).toBe(132);
    await expect(body.locator(".signature-block")).toHaveCount(1);
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();

    await expect.poll(() => receivedBy("anna", subject)).not.toBeNull();
    const mail = (await receivedBy("anna", subject))!;
    expectSignature(mail);
    expect(mail.bodyValues[mail.textBody[0]!.partId]!.value).toContain(
      "Max Becker\nDirekt: 4711\nWeber Haustechnik GmbH",
    );

    // Anna antwortet, Max antwortet ihr: Seine Signatur steht als Block über dem Zitat.
    const answer = `Re: ${subject}`;
    await page.goto("/mail");
    await page.getByRole("link", { name: /Gesendet/ }).click();
    await page.getByRole("list", { name: "Gesendet" }).getByText(subject).click();
    await page
      .getByRole("link", { name: /Antworten/ })
      .first()
      .click();
    await expect(body.locator(".signature-block")).toHaveCount(1);
    await body.locator("p").first().click();
    await page.keyboard.type("Noch etwas:");
    const to = page.getByRole("combobox", { name: "An" });
    if (!(await page.getByText(address("anna")).count())) {
      await to.fill(address("anna"));
      await page.keyboard.press("Enter");
    }
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();
    await expect.poll(() => receivedBy("anna", answer)).not.toBeNull();
    expect(expectSignature((await receivedBy("anna", answer))!).match(/src="cid:/g)).toHaveLength(
      2,
    );
    await removeMails("anna", "anna", [subject, answer]);
    await removeMails("max", "max", [subject, answer]);
  });

  test("die Signatur geht als Ganzes aus der Mail @phone", async ({ page }) => {
    await loginAt(page, "/settings?section=signature", "max");
    await pasteSource(page, SOURCE.replace("[Name]", "Max Becker"));
    await page.getByRole("button", { name: "Speichern" }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
    const body = await compose(page, unique("Ohne Signatur"));
    await body.getByRole("button", { name: "Signatur entfernen" }).click();
    await expect(body.locator(".signature-block")).toHaveCount(0);
    await expect(body).toContainText("Guten Tag,");
    await page.getByRole("button", { name: "Verwerfen" }).click();
  });

  test("ein kopiertes Logo kommt an seine Stelle: Menü, Tastatur und Editor", async ({ page }) => {
    await loginAt(page, "/settings?section=signature", "max");
    await copyLogo(page);
    const source = page.getByRole("textbox", { name: /HTML-Quelltext/ }).first();
    const gap = page.getByRole("button", { name: "Weber Logo einfügen" });
    const placed = page.getByRole("button", { name: "Weber Logo ersetzen" });
    const preview = "section[aria-label='Vorschau']";
    await page.getByRole("button", { name: "HTML", exact: true }).first().click();

    await source.fill(SOURCE);
    await gap.click();
    // Rollt die Seite, bleibt das Menü am Bild.
    const menu = page.getByRole("menu");
    const expectMenuAtPicture = () =>
      expect(async () => {
        const [list, picture] = [(await menu.boundingBox())!, (await gap.boundingBox())!];
        // Darüber oder darunter, je nach Platz.
        const between = Math.max(
          list.y - (picture.y + picture.height),
          picture.y - (list.y + list.height),
        );
        // Beides an derselben Messung: Bis das Menü nachrückt, überdeckt es das Bild (unter 0).
        expect(between).toBeGreaterThanOrEqual(0);
        expect(between).toBeLessThan(12);
      }).toPass({ timeout: 5_000 });
    await expectMenuAtPicture();
    const top = (await gap.boundingBox())!.y;
    await gap.evaluate((element) => {
      const { host } = element.getRootNode() as ShadowRoot;
      const ancestors = (node: Element | null): Element[] =>
        node ? [node, ...ancestors(node.parentElement)] : [];
      for (const box of ancestors(host)) box.scrollTop += 120;
    });
    expect((await gap.boundingBox())!.y).toBeLessThan(top - 50);
    await expectMenuAtPicture();
    await page.getByRole("menuitem", { name: "Aus der Zwischenablage einfügen" }).click();
    await expect(placed).toBeVisible();
    await expect.poll(() => shownWidth(page, preview)).toBe(132);

    await source.fill(SOURCE.replace("cid:A72D83E7", "cid:B"));
    await gap.focus();
    await page.keyboard.press("ControlOrMeta+v");
    await expect(placed).toBeVisible();

    await source.fill("<p>Weber</p>");
    await source.press("Home");
    await page.keyboard.press("ControlOrMeta+v");
    await expect(source).toHaveValue(/^<img src="bild-\d+" alt="[^"]*" width="240"><p>Weber<\/p>$/);

    await source.fill('<p>Weber <img src="cid:C" alt="Weber Logo" width="132"></p>');
    await page.getByRole("button", { name: "Editor", exact: true }).first().click();
    await gap.click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("textbox", { name: `Signatur ${address("max")}` })).toBeFocused();
    await page.keyboard.press("ControlOrMeta+v");
    await expect(gap).toHaveCount(0);
    await expect
      .poll(() => shownWidth(page, `[aria-label='Signatur ${address("max")}']`))
      .toBe(132);
  });

  test("eine Signatur aus einer geöffneten Mail kopiert: mit Layout, Logo und Farben", async ({
    page,
  }) => {
    // Dunkel gezeigt: Der Browser kopiert die Farben für den dunklen Grund.
    await page.emulateMedia({ colorScheme: "dark" });
    const subject = unique("Angebot Wartung");
    await importMail(subject);
    await loginAt(page, "/mail", "max");
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    const mail = page.frameLocator("iframe").first();
    const picture = mail.getByRole("img", { name: "Weber Logo" });
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .not.toBe(0);
    await mail.getByText("Weber Haustechnik GmbH").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ControlOrMeta+c");
    // In der App bleiben: Die Mail ist danach zu, ihr Bild nur noch gemerkt.
    await page.getByRole("link", { name: "Einstellungen" }).first().click();
    await page.getByRole("link", { name: "Signatur", exact: true }).first().click();

    const editor = page.getByRole("textbox", { name: `Signatur ${address("max")}` });
    await editor.click();
    await page.keyboard.press("ControlOrMeta+v");
    const logo = editor.locator('img[alt="Weber Logo"]');
    await expect(logo).toHaveAttribute("src", /^data:image\/png/);
    await expect
      .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    await page.getByRole("button", { name: "HTML", exact: true }).first().click();
    const source = page.getByRole("textbox", { name: /HTML-Quelltext/ }).first();
    await source.fill("");
    await source.press("ControlOrMeta+v");
    await expect(source).toHaveValue(/<table[\s\S]*src="bild-\d+"[\s\S]*Weber Haustechnik GmbH/);
    await expect(source).toHaveValue(/<strong style="color: rgb\(0, 127, 163\);">/);
    await expect(source).not.toHaveValue(/rgb\(250, 250, 250\)/);
    await expect.poll(() => shownWidth(page, "section[aria-label='Vorschau']")).toBe(132);
    await removeMails("max", "max", [subject]);
  });

  test("ein Bild im Editor: Alternativtext, Breite und Link", async ({ page }) => {
    await loginAt(page, "/settings?section=signature", "max");
    const editor = page.getByRole("textbox", { name: `Signatur ${address("max")}` });
    await editor.click();
    await page.keyboard.type("Max Becker ");
    await page
      .locator('input[type="file"][accept^="image/png"]')
      .first()
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: LOGO });
    const image = editor.locator('img[alt="logo"]');
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.width)).toBe(240);
    await image.click();
    await page.getByRole("button", { name: "Bild bearbeiten" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Bild bearbeiten" });
    await dialog.getByLabel("Alternativtext").fill("Weber Haustechnik");
    await dialog.getByLabel("Breite in Pixeln").fill("120");
    await dialog.getByLabel("Link").fill("https://weber-haustechnik.test");
    await dialog.getByRole("button", { name: "Übernehmen" }).click();
    const changed = editor.locator('a[href="https://weber-haustechnik.test"] img[src]');
    await expect(changed).toHaveAttribute("alt", "Weber Haustechnik");
    await expect.poll(() => changed.evaluate((img: HTMLImageElement) => img.width)).toBe(120);
    await page.getByRole("button", { name: "Speichern" }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
    const saved = (await identitiesOf("max")).find((i) => i.email === address("max"));
    expect(saved?.htmlSignature).toMatch(
      /<a [^>]*href="https:\/\/weber-haustechnik\.test"[^>]*><img [^>]*width="120"/,
    );
  });

  test("Firmen-Signatur: Logo und Layout für alle, eine Zeile ohne Angabe fällt weg", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await loginAt(page, "/admin?section=company-signature", "jonas");
    await pasteSource(page, SOURCE);
    await expect(page.locator("section[aria-label='Vorschau']")).toContainText("Anna Weber");
    const apply = async () => {
      await page.getByRole("button", { name: "Speichern und für alle übernehmen" }).click();
      await page.getByRole("button", { name: "Ja, weiter" }).click();
      await expect(page.getByRole("status").filter({ hasText: "übernommen" }).last()).toBeVisible();
    };
    await apply();
    for (const user of ["sandra", "anna"]) {
      const own = (await identitiesOf(user)).find((i) => i.email === address(user))!;
      expect(own.htmlSignature).toContain("data:image/png;base64,");
      expect(own.htmlSignature).toContain("font-family:Georgia,serif");
      expect(own.textSignature).toContain("Weber Haustechnik GmbH");
      expect(own.textSignature).not.toContain("Direkt");
      expect(own.htmlSignature).not.toMatch(/Direkt|\[Telefon\]|hacked/);
    }
    // Leer für die anderen Tests.
    await page.getByRole("textbox", { name: /HTML-Quelltext/ }).fill("");
    await apply();
  });

  test("die Tastatur geht vom Text zu „Senden“; die Löschtaste entfernt die Signatur", async ({
    page,
  }) => {
    await loginAt(page, "/settings?section=signature", "max");
    await pasteSource(page, SOURCE.replace("[Name]", "Max Becker"));
    await page.getByRole("button", { name: "Speichern" }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
    const body = await compose(page, unique("Tastatur"));
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Senden", exact: true })).toBeFocused();

    await body.press("ArrowDown");
    await expect(body.locator(".signature-block.ProseMirror-selectednode")).toBeVisible();
    await page.keyboard.press("Delete");
    await expect(body.locator(".signature-block")).toHaveCount(0);
  });

  test("im dunklen Design steht die Signatur im Editor auf weißem Papier", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await loginAt(page, "/settings?section=signature", "max");
    const field = page.getByRole("textbox", { name: /^Signatur/ }).first();
    await expect(field).toBeVisible();
    const colors = await field.evaluate((element) => {
      const paper = getComputedStyle(element.closest(".editor-content")!);
      return { text: getComputedStyle(element).color, paper: paper.backgroundColor };
    });
    expect(colors).toEqual({ text: "rgb(9, 9, 11)", paper: "rgb(255, 255, 255)" });
  });
});
