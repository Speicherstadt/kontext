/**
 * Die Vorschau einer HTML-Signatur zwischen Hell und Dunkel (#744): Dunkel sieht sie aus wie eine
 * gelesene Mail im dunklen Design, gespeichert und gesendet wird sie, wie sie war.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { updateIdentity } from "../src/jmap/settings";
import type { Identity } from "../src/jmap/types";
import {
  addMail,
  address,
  jmapAs,
  loginAt,
  mailsWithSubject,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";

/** Mit `user-select: text`, das eine Kopie aus einem anderen Programm mitbringen kann. */
const SIGNATURE =
  '<table><tbody><tr><td style="background-color:#ffffff"><b style="color:#1F497D">Max Becker</b></td>' +
  '<td><blockquote>Motto</blockquote><i style="user-select:text">Haustechnik</i> ' +
  '<a href="https://weber-haustechnik.test/">Website</a></td></tr></tbody></table>';

const ownIdentity = async () => {
  const { list } = await jmapAs("max").call<{ list: Identity[] }>(
    "Identity/get",
    { accountId: await personalAccountId("max") },
    ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail", "urn:ietf:params:jmap:submission"],
  );
  return list.find(({ email }) => email === address("max"))!;
};

const preview = (page: Page) => page.getByRole("region", { name: "Vorschau" }).first();

const openSource = async (page: Page, source: string) => {
  await page.getByRole("button", { name: "HTML", exact: true }).first().click();
  const field = page.getByRole("textbox", { name: /HTML-Quelltext/ }).first();
  await field.fill(source);
  return field;
};

/** Die Farben, wie der Browser sie zeigt: fester Text und Grund, Text ohne Farbe, Link und Zitat. */
const colorsIn = async (root: Locator) => {
  const style = (selector: string, name: "color" | "backgroundColor") =>
    root
      .locator(selector)
      .first()
      .evaluate((element, key) => getComputedStyle(element)[key], name);
  return {
    name: await style("b", "color"),
    paper: await style("td", "backgroundColor"),
    text: await style("i", "color"),
    link: await style("a", "color"),
    quote: await style("blockquote", "color"),
  };
};

const switchTo = async (page: Page, ground: "Hell" | "Dunkel") => {
  const button = preview(page).getByRole("button", { name: ground, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
};

/** In den Einstellungen dunkel ansehen, dann dieselbe Signatur in einer gelesenen Mail. */
const looksLikeRead = async (page: Page) => {
  const subject = unique("Signatur dunkel");
  await addMail("max", "max", subject, undefined, SIGNATURE);
  await page.emulateMedia({ colorScheme: "dark" });
  await loginAt(page, "/settings?section=signature", "max");
  await openSource(page, SIGNATURE);
  // Beginnt hell, auch im dunklen Design der App.
  expect((await colorsIn(preview(page))).name).toBe("rgb(31, 73, 125)");
  await switchTo(page, "Dunkel");
  const shown = await colorsIn(preview(page));
  expect(shown.name).not.toBe("rgb(31, 73, 125)");
  // `--bg` im dunklen Design (src/styles.css), auf dem auch die gelesene Mail steht.
  const ground = await preview(page)
    .locator("signature-paper")
    .evaluate((paper) => {
      const { host } = paper.getRootNode() as ShadowRoot;
      return getComputedStyle(host).backgroundColor;
    });
  expect(ground).toBe("rgb(9, 9, 11)");

  await page.goto("/mail");
  await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
  // Ab einem <blockquote> klappt die Leseansicht ein, was sie für das Zitat hält.
  await page.getByRole("button", { name: "Zitierten Text anzeigen" }).click();
  const mail = page.frameLocator("iframe").first().locator("body");
  await expect(mail.locator("b")).toBeVisible();
  expect(shown).toEqual(await colorsIn(mail));
  await removeMails("max", "max", [subject]);
};

test.describe("Vorschau der Signatur in Hell und Dunkel", () => {
  test.afterEach(async () => {
    const { id } = await ownIdentity();
    await updateIdentity(jmapAs("max"), await personalAccountId("max"), id, {
      htmlSignature: "",
      textSignature: "",
    });
  });

  test("dunkel wie eine gelesene Mail", async ({ page }) => {
    await looksLikeRead(page);
  });

  test("dunkel wie eine gelesene Mail @phone", async ({ page }) => {
    await looksLikeRead(page);
  });

  test("gespeichert und gesendet wird die Signatur, wie sie war", async ({ page }) => {
    await loginAt(page, "/settings?section=signature", "max");
    const field = await openSource(page, SIGNATURE);
    const copied = async () => {
      await page.evaluate(() => navigator.clipboard.writeText("leer"));
      await preview(page).locator("i").dblclick();
      await page.keyboard.press("ControlOrMeta+c");
      return page.evaluate(() => navigator.clipboard.readText());
    };
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    expect(await copied()).toContain("Haustechnik");
    await switchTo(page, "Dunkel");
    await expect(field).toHaveValue(SIGNATURE);
    // Kopieren lässt sich die dunkle Ansicht nicht: Ihre Farben kämen sonst in eine Signatur.
    expect(await copied()).toBe("leer");

    await page.getByRole("button", { name: "Speichern" }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
    expect((await ownIdentity()).htmlSignature).toContain(SIGNATURE);

    const subject = unique("Signatur gesendet");
    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill(address("anna"));
    await page.keyboard.press("Enter");
    await page.getByLabel("Betreff").fill(subject);
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).locator("p").first().click();
    await page.keyboard.type("Guten Tag,");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();
    const received = async () => {
      const [mail] = await mailsWithSubject<{ bodyValues: Record<string, { value: string }> }>(
        jmapAs("anna"),
        await personalAccountId("anna"),
        [subject],
        ["bodyValues"],
        { get: { fetchAllBodyValues: true } },
      );
      return Object.values(mail?.bodyValues ?? {})
        .map(({ value }) => value)
        .join("\n");
    };
    await expect.poll(received).toContain('<b style="color:#1F497D">Max Becker</b>');
    expect(await received()).toContain('<td style="background-color:#ffffff">');
    await removeMails("anna", "anna", [subject]);
    await removeMails("max", "max", [subject]);
  });

  test("auch an der Firmen-Signatur, mit der Tastatur und mit Bildern als Knöpfen", async ({
    page,
  }) => {
    await loginAt(page, "/settings?section=company-signature", "jonas");
    await openSource(page, `${SIGNATURE}<p>[Name] <img src="cid:x" alt="Logo" width="120"></p>`);
    await expect(preview(page)).toContainText("Anna Weber");
    await preview(page).getByRole("button", { name: "Hell", exact: true }).focus();
    await page.keyboard.press("Tab");
    const dark = preview(page).getByRole("button", { name: "Dunkel", exact: true });
    await expect(dark).toBeFocused();
    await page.keyboard.press("Space");
    await expect(dark).toHaveAttribute("aria-pressed", "true");
    await expect(preview(page)).toContainText("Andere Mailprogramme");
    await page.keyboard.press("Tab");
    const gap = preview(page).getByRole("button", { name: "Logo einfügen" });
    await expect(gap).toBeFocused();
    // Auf dunklem Grund hell, sonst sähe man weder den Platzhalter noch den Fokus.
    await expect(gap).toHaveCSS("border-top-color", "rgb(161, 161, 170)");
    await expect(gap).toHaveCSS("outline-color", "rgb(250, 250, 250)");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Datei wählen …" })).toBeVisible();
  });
});
