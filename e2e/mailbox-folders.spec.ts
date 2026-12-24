/**
 * Die Ordner aller Postfächer gleichzeitig in der Seitenleiste (#428): Jedes Postfach ist gleich
 * aufgebaut und klappt an seiner Kopfzeile auf und zu; das eigene bleibt oben.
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
import { mailboxHeading, mailboxNav, startNewFolder } from "./sidebar";

const INFO = address("info");

const mailboxes = (page: Page) => page.getByRole("navigation", { name: "Postfächer" });
const fold = (page: Page) => mailboxHeading(page, "info");
const ownHeading = (page: Page) => mailboxHeading(page, "jonas");
const own = (page: Page) => mailboxNav(page, "jonas");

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
    await expect(own(page).getByRole("link", { name: "Lieferanten", exact: true })).toBeVisible();
    await expect(own(page)).not.toContainText("info@");

    await page.reload();
    await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
    // Zugeklappt steht die Kopfzeile des Postfachs für den offenen Ordner.
    await fold(page).click();
    await expect(fold(page)).toHaveAttribute("aria-current", "true");
  });

  test("baut info@ auf wie das eigene Postfach; die Kopfzeile klappt nur", async ({ page }) => {
    const url = page.url();
    await fold(page).click();
    await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
    // Die Kopfzeile öffnet nicht den Posteingang.
    await expect(page).toHaveURL(url);
    const info = mailboxNav(page, "info");
    // Erst die Standardordner, dann eine Linie, dann die eigenen Ordner, ohne Überschrift dazwischen.
    const rows = await info.getByRole("link").allTextContents();
    expect(rows[0]).toMatch(/^Posteingang/);
    expect(rows.indexOf("Erledigt")).toBeGreaterThan(
      rows.findIndex((row) => /^Gesendet/.test(row)),
    );
    await expect(info.getByRole("separator")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Eigene Ordner" })).toHaveCount(0);
    // Jede Kopfzeile nennt die Ungelesenen im Posteingang, offen wie zu.
    const unread = await info.getByRole("link", { name: /^Posteingang/ }).textContent();
    await expect(fold(page)).toHaveText(`${INFO} ${unread?.replace("Posteingang", "") ?? ""}`);
  });

  test("zeigt leeres Spam nur im eigenen Postfach, nicht in info@", async ({ page }) => {
    await fold(page).click();
    const info = mailboxNav(page, "info");
    await expect(info.getByRole("link", { name: /^Posteingang/ })).toBeVisible();
    await expect(own(page).getByRole("link", { name: /^Spam/ })).toBeVisible();
    await expect(info.getByRole("link", { name: /^Spam/ })).toHaveCount(0);
  });

  test("klappt das eigene Postfach zu, markiert es und merkt sich das", async ({ page }) => {
    await page.getByRole("link", { name: "Lieferanten", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Lieferanten/ })).toBeVisible();

    await ownHeading(page).click();
    // Der offene Ordner liegt im zugeklappten Postfach: Seine Kopfzeile ist markiert.
    await expect(ownHeading(page)).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("link", { name: /^Posteingang/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Lieferanten", exact: true })).toHaveCount(0);

    await page.reload();
    await expect(ownHeading(page)).toHaveAttribute("aria-expanded", "false");
    await ownHeading(page).click();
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
    const rows = await mailboxes(page)
      .getByRole("button", { name: /^Ordner von / })
      .allTextContents();
    const unread = rows.reduce((sum, text) => sum + Number(text.match(/(\d+)$/)?.[1] ?? 0), 0);
    await heading.click();
    await expect(fold(page)).toHaveCount(0);
    await expect(heading).toHaveText(unread ? `Postfächer ${unread}` : "Postfächer");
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
      await expect(page.getByRole("status")).toHaveText(`Nach „Erledigt“ in ${INFO} verschoben`);
      await expect(row).toHaveCount(0);

      await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
      await expect(page.getByRole("list", { name: "Erledigt" }).getByText(subject)).toBeVisible();
    } finally {
      await removeMails("jonas", "info", [subject]);
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("klappt info@ auf, wenn eine gezogene Mail auf seiner Kopfzeile ruht", async ({ page }) => {
    const subject = unique("Lieferschein");
    await addMail("jonas", "jonas", subject);
    try {
      await page.reload();
      const row = page
        .getByRole("list", { name: "Posteingang" })
        .getByRole("link", { name: new RegExp(subject) });
      await expect(fold(page)).toHaveAttribute("aria-expanded", "false");
      await row.hover();
      await page.mouse.down();
      // Zweimal: Erst die zweite Bewegung meldet in jedem Browser „dragover“.
      await fold(page).hover();
      await fold(page).hover();
      await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
      const folder = mailboxes(page).getByRole("link", { name: "Erledigt" });
      await folder.hover();
      await folder.hover();
      await page.mouse.up();
      await expect(page.getByRole("status")).toHaveText(`Nach „Erledigt“ in ${INFO} verschoben`);
      await expect(row).toHaveCount(0);
      await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
    } finally {
      await removeMails("jonas", "info", [subject]);
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("legt einen Ordner in info@ an", async ({ page }) => {
    const folder = unique("Ausschreibungen");
    try {
      await fold(page).click();
      // Am Desktop zeigt sich „+“, solange die Kopfzeile überfahren wird.
      await startNewFolder(page, "info");
      await page.getByLabel("Name des Ordners").fill(folder);
      await page.getByRole("dialog").getByRole("button", { name: "Ordner anlegen" }).click();
      await expect(mailboxes(page).getByRole("link", { name: folder })).toBeVisible();
      await expect(own(page)).not.toContainText(folder);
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
      await startNewFolder(page, "info");
      await page.getByLabel("Name des Ordners").fill(folder);
      await page.getByRole("dialog").getByRole("button", { name: "Ordner anlegen" }).click();
      await expect(mailboxes(page).getByRole("link", { name: folder })).toBeVisible();
    } finally {
      await removeInfoFolder(folder);
    }
  });

  test("gibt den Fokus nach „Ordner anlegen in …“ an „+“ zurück", async ({ page }) => {
    await fold(page).focus();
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
    await expect(ownHeading(page)).toHaveAttribute("aria-expanded", "true");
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

  test("hat an jeder Kopfzeile „+“ für einen neuen Ordner", async ({ page }) => {
    await expect(
      own(page).getByRole("button", { name: `Ordner anlegen in ${address("jonas")}` }),
    ).toHaveCount(1);
    await expect(
      mailboxNav(page, "info").getByRole("button", { name: `Ordner anlegen in ${INFO}` }),
    ).toHaveCount(1);
  });

  test("nennt im Dialog das Postfach, in dem der Ordner entsteht", async ({ page }) => {
    await startNewFolder(page, "info");
    await expect(page.getByRole("dialog", { name: `Ordner anlegen in ${INFO}` })).toBeVisible();
  });

  test("klappt info@ am Handy im Ordner-Bildschirm auf und merkt sich das @phone", async ({
    page,
  }) => {
    const folders = `/mail/${await personalAccountId("jonas")}/inbox?folders=true`;
    await page.goto(folders);
    await fold(page).click();
    await ownHeading(page).click();
    await mailboxes(page).getByRole("link", { name: "Erledigt" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Erledigt/ })).toContainText(INFO);

    await page.goto(folders);
    await expect(fold(page)).toHaveAttribute("aria-expanded", "true");
    await expect(ownHeading(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("link", { name: "Lieferanten", exact: true })).toHaveCount(0);
  });

  test("„Zurück“ im Ordner-Bildschirm führt in die Liste über alle Postfächer zurück @phone", async ({
    page,
  }) => {
    const back = page.getByRole("link", { name: "Zurück", exact: true });

    await page.goto("/mail/all/flagged?folders=true");
    await back.click();
    await expect(page).toHaveURL(/\/mail\/all\/flagged$/);
    await expect(page.getByRole("heading", { level: 1, name: /^Alle Markierten/ })).toBeVisible();

    await page.goto("/mail/all/search?q=Angebot&folders=true");
    await back.click();
    await expect(page).toHaveURL(/\/mail\/all\/search\?q=Angebot$/);

    // Aus einem normalen Ordner wie bisher in dessen Liste.
    const own = await personalAccountId("jonas");
    await page.goto(`/mail/${own}/inbox?folders=true`);
    await back.click();
    await expect(page).toHaveURL(new RegExp(`/mail/${own}/[^/?]+$`));
    await expect(page.getByRole("heading", { level: 1, name: /^Posteingang/ })).toBeVisible();
  });

  for (const tag of ["", " @phone"]) {
    test(`merkt sich den zugeklappten Unterordner und markiert ihn${tag}`, async ({ page }) => {
      const folders = `/mail/${await personalAccountId("jonas")}/inbox?folders=true`;
      if (tag) await page.goto(folders);
      const arrow = own(page).getByRole("button", { name: "Kunden", exact: true });
      const child = own(page).getByRole("link", { name: "Hoffmann", exact: true });
      await child.click();
      await expect(page.getByRole("heading", { level: 1, name: /^Hoffmann/ })).toBeVisible();
      if (tag) await page.goto(`${page.url()}?folders=true`);

      // Mit der Tastatur, wie an der Kopfzeile eines Abschnitts.
      await arrow.press("Enter");
      await expect(arrow).toHaveAttribute("aria-expanded", "false");
      await expect(child).toHaveCount(0);
      await expect(own(page).getByRole("link", { name: "Kunden", exact: true })).toHaveAttribute(
        "aria-current",
        "true",
      );

      await page.reload();
      await expect(arrow).toHaveAttribute("aria-expanded", "false");
      await arrow.click();
      await expect(child).toBeVisible();
    });
  }
});
