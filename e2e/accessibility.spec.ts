import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { messageIn, newChannel, write } from "./chat-helpers";
import { planMail } from "./held-mail";
import { addMail, login, unique } from "./helpers";

/**
 * WCAG 2.2 AA as far as a machine can check it (axe-core): every page in light and dark, on the
 * desktop and the phone. What a machine cannot judge (reading order, sensible labels, a screen
 * reader's run through the app) is listed in docs/accessibility.md.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PAGES = [
  "/start",
  "/mail",
  "/compose",
  "/calendar",
  "/contacts",
  "/chat",
  "/tasks",
  "/settings",
  "/settings?section=company-audit",
  "/documents",
  "/second-step",
];

const violations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG)
    // Pinch zoom is off on purpose, like in an installed app (index.html, styles.css); text grows
    // with the browser's and the system's text size instead (docs/accessibility.md).
    .disableRules(["meta-viewport"])
    // The box that picks a mail is 16 px, but the whole 36 px column beside the row clicks it
    // (message-row.tsx), which axe cannot see.
    .exclude('input[type="checkbox"][aria-label$="auswählen"]')
    // The account menu shows the person's initials as a picture of them, like a photo (hidden from
    // screen readers), and is named by the full address; axe takes the initials for a text label.
    .exclude('nav[aria-label="Apps"] > button[aria-haspopup="menu"]')
    .analyze();
  return violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`,
  );
};

const checkPages = async (page: Page, theme: "light" | "dark") => {
  await page.emulateMedia({ colorScheme: theme });
  await page.goto("/login");
  await expect(page.getByLabel("Passwort")).toBeVisible();
  expect(await violations(page), "/login").toEqual([]);
  await login(page);
  for (const path of PAGES) {
    await page.goto(path);
    // Lists, events and messages come in after the page itself; the push channel never lets
    // the network go idle.
    await page.waitForTimeout(1500);
    expect(await violations(page), path).toEqual([]);
  }
};

for (const theme of ["light", "dark"] as const) {
  test(`Alle Seiten halten WCAG 2.2 AA ein, soweit axe es prüft (${theme})`, async ({ page }) => {
    test.setTimeout(120_000);
    await checkPages(page, theme);
  });

  test(`Alle Seiten halten am Handy WCAG 2.2 AA ein, soweit axe es prüft (${theme}) @phone`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await checkPages(page, theme);
  });
}

/**
 * The right-click menu of a mail with a submenu open, the "…" of the selection bar and the
 * right-click menu of a folder.
 */
for (const theme of ["light", "dark"] as const) {
  test(`Das Rechtsklick-Menü einer Mail hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    const subject = unique("Barrierefrei Menü");
    await addMail("jonas", "jonas", subject);
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    const line = page.getByRole("link", { name: new RegExp(subject) });
    await line.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Kategorie" }).click();
    await expect(page.getByRole("menu", { name: "Kategorie" })).toBeVisible();
    expect(await violations(page), "Rechtsklick-Menü").toEqual([]);

    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await line.click({ modifiers: ["ControlOrMeta"] });
    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await expect(page.getByRole("menuitem", { name: "Antworten", exact: true })).toBeVisible();
    expect(await violations(page), "„…“ der Auswahlleiste").toEqual([]);

    await page.keyboard.press("Escape");
    await page
      .getByRole("link", { name: /^Posteingang/ })
      .first()
      .click({ button: "right" });
    await expect(page.getByRole("menu", { name: "Ordnermenü „Posteingang“" })).toBeVisible();
    expect(await violations(page), "Rechtsklick-Menü eines Ordners").toEqual([]);
  });
}

/** „Alle Geplanten“ und eine geplante Mail mit ihrem Hinweis und „Nicht senden“. */
for (const theme of ["light", "dark"] as const) {
  test(`Der Ordner Geplant hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    const mail = await planMail(page, "jonas", "info", unique("Barrierefrei geplant"));
    try {
      await page.goto("/mail/all/scheduled");
      const line = page.getByRole("link", { name: new RegExp(mail.subject) });
      await expect(line).toBeVisible();
      expect(await violations(page), "Alle Geplanten").toEqual([]);
      await line.click();
      await expect(page.getByRole("button", { name: "Nicht senden" })).toBeVisible();
      expect(await violations(page), "geplante Mail").toEqual([]);
    } finally {
      await mail.remove();
    }
  });
}

/** The chat's right-click menus: on a message and on a channel in the list. */
for (const theme of ["light", "dark"] as const) {
  test(`Die Rechtsklick-Menüs im Chat halten WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    const slug = await newChannel(page, ["Max Becker"]);
    const text = unique("Barrierefrei Chat");
    await write(page, text);
    await messageIn(page, text)
      .getByText(text)
      .click({ button: "right", position: { x: 4, y: 8 } });
    await expect(page.getByRole("menu", { name: "Aktionen zur Nachricht" })).toBeVisible();
    expect(await violations(page), "Rechtsklick auf eine Nachricht").toEqual([]);

    await page.keyboard.press("Escape");
    await page
      .getByRole("navigation", { name: "Kanäle" })
      .first()
      .getByRole("link", { name: slug })
      .click({ button: "right" });
    await expect(page.getByRole("menu", { name: slug })).toBeVisible();
    expect(await violations(page), "Rechtsklick auf einen Kanal").toEqual([]);
  });
}

/** The right-click menu of a contact in the list, with the submenu of the groups open. */
for (const theme of ["light", "dark"] as const) {
  test(`Das Rechtsklick-Menü eines Kontakts hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    await page.goto("/contacts");
    await page.getByRole("link", { name: /Markus Hoffmann/ }).click({ button: "right" });
    await page
      .getByRole("menu", { name: "Markus Hoffmann" })
      .getByRole("menuitem", { name: "Zu Gruppe hinzufügen" })
      .click();
    await expect(page.getByRole("menu", { name: "Zu Gruppe hinzufügen" })).toBeVisible();
    expect(await violations(page), "Rechtsklick auf einen Kontakt").toEqual([]);
  });
}

/** The right-click menu of a calendar in the sidebar, with its check mark for showing it. */
for (const theme of ["light", "dark"] as const) {
  test(`Das Rechtsklick-Menü eines Kalenders hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    await page.goto("/calendar");
    await page.getByText("Mein Kalender", { exact: true }).click({ button: "right" });
    await expect(page.getByRole("menu", { name: "Kalendermenü „Mein Kalender“" })).toBeVisible();
    expect(await violations(page), "Rechtsklick auf einen Kalender").toEqual([]);
  });
}

/** The right-click menu of an appointment in the list, with the submenu of deleting open. */
for (const theme of ["light", "dark"] as const) {
  test(`Das Rechtsklick-Menü eines Termins hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    // The list holds the weekly team meeting of the test data (dev/seed-pim.ts).
    await page.goto("/calendar?view=agenda");
    await page.getByText("Teambesprechung").first().click({ button: "right" });
    await page
      .getByRole("menu", { name: "Teambesprechung" })
      .getByRole("menuitem", { name: "Löschen" })
      .click();
    await expect(page.getByRole("menu", { name: "Löschen" })).toBeVisible();
    expect(await violations(page), "Rechtsklick auf einen Termin").toEqual([]);
  });
}

/**
 * Ein Menü hinter einem Knopf („Sortieren“, „…“ des Ordners, das Benutzermenü, „Wiedervorlage“ und
 * „…“ der offenen Mail) lässt die Seite für axe, wie sie war.
 */
for (const theme of ["light", "dark"] as const) {
  test(`Ein Menü hinter einem Knopf hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    const subject = unique("Barrierefrei Knopf");
    await addMail("jonas", "jonas", subject);
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    await page.getByRole("button", { name: /^Sortierung:/ }).click();
    await expect(page.getByRole("menuitemradio").first()).toBeVisible();
    expect(await violations(page), "Sortieren").toEqual([]);

    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: /^Ordnermenü/ })
      .first()
      .click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect(await violations(page), "Ordnermenü").toEqual([]);

    await page.keyboard.press("Escape");
    await page.getByRole("navigation", { name: "Apps" }).getByRole("button", { name: /@/ }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect(await violations(page), "Benutzermenü").toEqual([]);

    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: new RegExp(subject) }).click();
    await page.getByRole("button", { name: "Wiedervorlage" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect(await violations(page), "Wiedervorlage der offenen Mail").toEqual([]);

    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect(await violations(page), "„…“ der offenen Mail").toEqual([]);
  });
}

/**
 * A question before an action is a dialog of the app (confirm.tsx), here from the "…" menu of a
 * channel: axe with it open, the focus on „Abbrechen“, and after Escape back on the menu's button.
 */
for (const theme of ["light", "dark"] as const) {
  test(`Eine Rückfrage hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    const slug = await newChannel(page, ["Max Becker"]);
    const more = page.getByRole("button", { name: "Mehr zum Kanal" });
    await more.click();
    await page.getByRole("menuitem", { name: "Kanal löschen" }).click();
    const question = page.getByRole("alertdialog", { name: new RegExp(`${slug} mit allen`) });
    await expect(question.getByRole("button", { name: "Abbrechen" })).toBeFocused();
    expect(await violations(page), "Rückfrage").toEqual([]);

    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
    await expect(more).toBeFocused();
    await expect(page.getByRole("heading", { name: `# ${slug}` })).toBeVisible();
  });
}

/** The right-click menu of a task in the list, with the submenu of the priorities open. */
for (const theme of ["light", "dark"] as const) {
  test(`Das Rechtsklick-Menü einer Aufgabe hält WCAG 2.2 AA ein (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await login(page);
    await page.goto("/tasks");
    const name = unique("Barrierefrei Aufgabe");
    await page.getByRole("textbox", { name: "Neue Aufgabe" }).fill(name);
    await page.keyboard.press("Enter");
    await page.getByRole("link", { name: new RegExp(name) }).click({ button: "right" });
    await page.getByRole("menu", { name }).getByRole("menuitem", { name: "Priorität" }).click();
    await expect(page.getByRole("menu", { name: "Priorität" })).toBeVisible();
    expect(await violations(page), "Rechtsklick auf eine Aufgabe").toEqual([]);
  });
}
