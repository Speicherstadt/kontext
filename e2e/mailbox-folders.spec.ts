/**
 * Die Ordner aller Postfächer gleichzeitig in der Seitenleiste (#428): Jeder Abschnitt klappt auf
 * und zu, ein gemeinsames Postfach wie info@ klappt in seine Ordner auf, das eigene bleibt oben.
 */
import { expect, type Page, test } from "@playwright/test";
import {
  addMail,
  address,
  jmapAs,
  login,
  mailboxAccountId,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";

const INFO = address("info");

const mailboxes = (page: Page) => page.getByRole("navigation", { name: "Postfächer" });
const fold = (page: Page) =>
  mailboxes(page).getByRole("button", { name: `Ordner von ${INFO}`, exact: true });
const ownHeading = (page: Page) =>
  page
    .getByRole("navigation", { name: /^jonas@/ })
    .getByRole("button", { name: /^Ordner von jonas@/ });
const ownFolders = (page: Page) => page.getByRole("button", { name: "Eigene Ordner", exact: true });

/** Löscht einen Ordner von info@, den ein Test angelegt hat. */
const removeInfoFolder = async (name: string) => {
  const client = jmapAs("jonas");
  const accountId = await mailboxAccountId("jonas", "info");
  const { list } = await client.call<{ list: { id: string; name: string }[] }>("Mailbox/get", {
    accountId,
    properties: ["name"],
  });
  const folder = list.find((box) => box.name === name);
  if (folder) await client.call("Mailbox/set", { accountId, destroy: [folder.id] });
};

test.describe("Ordner aller Postfächer in der Seitenleiste", () => {
  test.beforeEach(async ({ page }) => login(page));

  test("klappt info@ auf, behält die eigenen Ordner und merkt sich das", async ({ page }) => {
    await expect(fold(page)).toHaveAttribute("aria-expanded", "false");
    await expect(mailboxes(page).getByRole("link", { name: "Erledigt" })).toHaveCount(0);

    await fold(page).click();
    await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Erledigt/ })).toContainText(INFO);
    const own = page.getByRole("navigation", { name: "Eigene Ordner" });
    await expect(own.getByRole("link", { name: "Lieferanten", exact: true })).toBeVisible();
    await expect(own).not.toContainText("info@");

    await page.reload();
    await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
    // Zugeklappt steht die Zeile des Postfachs für den offenen Ordner.
    await fold(page).click();
    await expect(mailboxes(page).getByRole("link", { name: /^info@/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  test("klappt das eigene Postfach und „Eigene Ordner“ zu, markiert sie und merkt sich das", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "Lieferanten", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Lieferanten/ })).toBeVisible();

    await ownFolders(page).click();
    await expect(ownFolders(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("link", { name: "Lieferanten", exact: true })).toHaveCount(0);
    // Der offene Ordner liegt im zugeklappten Abschnitt: Seine Kopfzeile ist markiert.
    await expect(ownFolders(page)).toHaveAttribute("aria-current", "true");

    await ownHeading(page).click();
    await expect(ownHeading(page)).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("link", { name: /^Posteingang/ })).toHaveCount(0);
    await expect(ownFolders(page)).toHaveCount(0);

    await page.reload();
    await expect(ownHeading(page)).toHaveAttribute("aria-expanded", "false");
    await ownHeading(page).click();
    await expect(page.getByRole("link", { name: /^Posteingang/ })).toBeVisible();
    await expect(ownFolders(page)).toHaveAttribute("aria-expanded", "false");
    await ownFolders(page).click();
    await expect(page.getByRole("link", { name: "Lieferanten", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("klappt „Postfächer“ zu und markiert es, solange ein Ordner von info@ offen ist", async ({
    page,
  }) => {
    await fold(page).click();
    await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
    const heading = page.getByRole("button", { name: /^Postfächer/ });
    // Zugeklappt nennt die Überschrift die Ungelesenen aller Zeilen darunter.
    const rows = await mailboxes(page).getByRole("link", { name: /@/ }).allTextContents();
    const unread = rows.reduce((sum, text) => sum + Number(text.match(/(\d+)$/)?.[1] ?? 0), 0);
    await heading.click();
    await expect(fold(page)).toHaveCount(0);
    await expect(heading).toHaveText(unread ? `Postfächer${unread}` : "Postfächer");
    await expect(heading).toHaveAttribute("aria-current", "true");
    await page.reload();
    await expect(heading).toHaveAttribute("aria-expanded", "false");
  });

  test("zieht eine Mail aus dem eigenen Posteingang in einen Ordner von info@", async ({
    page,
  }) => {
    const subject = unique("Rückfrage Angebot");
    await addMail("jonas", "jonas", subject);
    try {
      await page.reload();
      await fold(page).click();
      const row = page
        .getByRole("list", { name: "Posteingang" })
        .getByRole("link", { name: new RegExp(subject) });
      await row.dragTo(mailboxes(page).getByRole("link", { name: "Erledigt" }));
      await expect(page.getByRole("status")).toHaveText("Nach „Erledigt“ verschoben");
      await expect(row).toHaveCount(0);

      await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
      await expect(page.getByRole("list", { name: "Erledigt" }).getByText(subject)).toBeVisible();
    } finally {
      await removeMails("jonas", "info", [subject]);
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("legt einen Ordner in info@ an", async ({ page }) => {
    const folder = unique("Ausschreibungen");
    try {
      await fold(page).click();
      // Am Desktop zeigt sich „+“, solange die Zeile überfahren wird.
      await mailboxes(page)
        .getByRole("link", { name: /^info@/ })
        .hover();
      await mailboxes(page)
        .getByRole("button", { name: `Ordner anlegen in ${INFO}` })
        .click();
      await page.getByLabel("Name des Ordners").fill(folder);
      await page.getByRole("dialog").getByRole("button", { name: "Ordner anlegen" }).click();
      await expect(mailboxes(page).getByRole("link", { name: folder })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Eigene Ordner" })).not.toContainText(
        folder,
      );
    } finally {
      await removeInfoFolder(folder);
    }
  });

  test("legt einen Ordner oben in info@ an, während ein eigener Ordner offen ist", async ({
    page,
  }) => {
    const folder = unique("Angebote");
    try {
      await page.getByRole("link", { name: "Lieferanten", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: /^Lieferanten/ })).toBeVisible();
      await fold(page).click();
      await mailboxes(page)
        .getByRole("link", { name: /^info@/ })
        .hover();
      await mailboxes(page)
        .getByRole("button", { name: `Ordner anlegen in ${INFO}` })
        .click();
      await page.getByLabel("Name des Ordners").fill(folder);
      await page.getByRole("dialog").getByRole("button", { name: "Ordner anlegen" }).click();
      await expect(mailboxes(page).getByRole("link", { name: folder })).toBeVisible();
    } finally {
      await removeInfoFolder(folder);
    }
  });

  test("gibt den Fokus nach „Ordner anlegen in …“ an „+“ zurück", async ({ page }) => {
    await mailboxes(page)
      .getByRole("link", { name: /^info@/ })
      .focus();
    await page.keyboard.press("Tab");
    const add = mailboxes(page).getByRole("button", { name: `Ordner anlegen in ${INFO}` });
    await expect(add).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // DESIGN.md, „Dialoge“: Der Fokus kehrt zum Auslöser zurück.
    await expect(add).toBeFocused();
  });

  test("nennt die Kopfzeile des eigenen Postfachs nicht wie das Konto-Menü", async ({ page }) => {
    // Screenreader und Sprachsteuerung unterscheiden Knöpfe am Namen: Einer öffnet das
    // Konto-Menü der App-Leiste, der andere klappt die Ordner zu.
    await expect(page.getByRole("button", { name: address("jonas"), exact: true })).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: `Ordner von ${address("jonas")}`, exact: true }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  test("markiert nach der Anmeldung den offenen Posteingang auch für Screenreader", async ({
    page,
  }) => {
    // Die Adresse sagt nur „inbox“, der Link nennt die ID des Ordners.
    await expect(page).toHaveURL(/\/mail\/[^/]+\/inbox/);
    await expect(page.getByRole("link", { name: /^Posteingang/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("nennt das Menü der Zeile von info@ nach info@", async ({ page }) => {
    // Sonst hieße es wie das Menü des eigenen Posteingangs darüber.
    await expect(
      mailboxes(page).getByRole("button", { name: `Ordnermenü „${INFO}“`, exact: true }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: "Ordnermenü „Posteingang“", exact: true }),
    ).toHaveCount(1);
  });

  test("nennt im Dialog das Postfach, in dem der Ordner entsteht", async ({ page }) => {
    await mailboxes(page)
      .getByRole("link", { name: /^info@/ })
      .hover();
    await mailboxes(page)
      .getByRole("button", { name: `Ordner anlegen in ${INFO}` })
      .click();
    await expect(page.getByRole("dialog", { name: `Ordner anlegen in ${INFO}` })).toBeVisible();
  });

  test("klappt info@ am Handy im Ordner-Bildschirm auf und merkt sich das @phone", async ({
    page,
  }) => {
    const folders = `/mail/${await personalAccountId("jonas")}/inbox?folders=true`;
    await page.goto(folders);
    await fold(page).click();
    await ownFolders(page).click();
    await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Erledigt/ })).toContainText(INFO);

    await page.goto(folders);
    await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
    await expect(ownFolders(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("link", { name: "Lieferanten", exact: true })).toHaveCount(0);
  });
});
