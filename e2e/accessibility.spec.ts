import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Request, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { messageIn, newChannel, write } from "./chat-helpers";
import { planMail } from "./held-mail";
import { addMail, login, loginAt, unique } from "./helpers";
import { atRest } from "./motion";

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
  // Gewählter Tag und heute nebeneinander.
  `/calendar?date=${berlinDay(1)}`,
  "/contacts",
  "/chat",
  "/tasks",
  "/settings",
  "/admin",
  "/admin?section=company-audit",
  "/documents",
  "/second-step",
];

const violations = async (page: Page) => {
  await atRest(page);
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

/** Both themes on the page as it stands: the app follows the system's setting at once (use-theme.ts). */
const expectAccessible = async (page: Page, what: string) => {
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator("html")).toContainClass(theme);
    // A color halfway through its transition has another contrast.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    expect.soft(await violations(page), `${what} (${theme})`).toEqual([]);
  }
};

/**
 * Opens pages one after the other, each until lists, events and messages are there: nothing asked
 * for half a second. Playwright's "networkidle" never comes, the push channel stays open.
 */
const visitor = (page: Page) => {
  const open = new Set<Request>();
  const seen = { at: 0 };
  const done = (request: Request) => {
    if (open.delete(request)) seen.at = Date.now();
  };
  page.on("request", (request) => {
    if (request.resourceType() === "eventsource" || request.url().includes("/eventsource/")) return;
    open.add(request);
    seen.at = Date.now();
  });
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return async (path: string) => {
    open.clear();
    await page.goto(path);
    await expect(page.locator("button, input").filter({ visible: true }).first()).toBeVisible();
    await expect
      .poll(
        () => (Date.now() - seen.at > 500 ? [...open].map((request) => request.url()) : "busy"),
        { message: path, intervals: [100] },
      )
      .toEqual([]);
  };
};

const checkPages = async (page: Page) => {
  await page.goto("/login");
  await expect(page.getByLabel("Passwort")).toBeVisible();
  await expectAccessible(page, "/login");
  await login(page);
  const visit = visitor(page);
  for (const path of PAGES) {
    await visit(path);
    await expectAccessible(page, path);
  }
};

test("Alle Seiten halten WCAG 2.2 AA ein, soweit axe es prüft", async ({ page }) => {
  test.setTimeout(120_000);
  await checkPages(page);
});

test("Alle Seiten halten am Handy WCAG 2.2 AA ein, soweit axe es prüft @phone", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await checkPages(page);
});

test("Der Ordner-Bildschirm am Handy hält WCAG 2.2 AA ein, auch gefiltert @phone", async ({
  page,
}) => {
  await login(page);
  await page.locator('a[href*="folders=true"]').click();
  await expect(page.getByRole("link", { name: /^Posteingang/ })).toBeVisible();
  await expectAccessible(page, "Ordner-Bildschirm");
  await page.getByRole("searchbox", { name: "Ordner filtern" }).fill("e");
  await expect(page.getByRole("link", { name: /^Erledigt info@/ })).toBeVisible();
  await expectAccessible(page, "gefilterte Ordner");
});

/**
 * The right-click menu of a mail with a submenu open, the "…" of the selection bar and the
 * right-click menu of a folder.
 */
test("Das Rechtsklick-Menü einer Mail hält WCAG 2.2 AA ein", async ({ page }) => {
  const subject = unique("Barrierefrei Menü");
  await addMail("jonas", "jonas", subject);
  await login(page);
  const line = page.getByRole("link", { name: new RegExp(subject) });
  await line.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Kategorie" }).click();
  await expect(page.getByRole("menu", { name: "Kategorie" })).toBeVisible();
  await expectAccessible(page, "Rechtsklick-Menü");

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await line.click({ modifiers: ["ControlOrMeta"] });
  await page.getByRole("button", { name: "Weitere Aktionen" }).click();
  await expect(page.getByRole("menuitem", { name: "Antworten", exact: true })).toBeVisible();
  await expectAccessible(page, "„…“ der Auswahlleiste");

  await page.keyboard.press("Escape");
  await page
    .getByRole("link", { name: /^Posteingang/ })
    .first()
    .click({ button: "right" });
  await expect(page.getByRole("menu", { name: "Ordnermenü „Posteingang“" })).toBeVisible();
  await expectAccessible(page, "Rechtsklick-Menü eines Ordners");
});

/** „Alle Geplanten“ und eine geplante Mail mit ihrem Hinweis und „Nicht senden“. */
test("Der Ordner Geplant hält WCAG 2.2 AA ein", async ({ page }) => {
  await login(page);
  const mail = await planMail(page, "jonas", "info", unique("Barrierefrei geplant"));
  try {
    await page.goto("/mail/all/scheduled");
    const line = page.getByRole("link", { name: new RegExp(mail.subject) });
    await expect(line).toBeVisible();
    await expectAccessible(page, "Alle Geplanten");
    await line.click();
    await expect(page.getByRole("button", { name: "Nicht senden" })).toBeVisible();
    await expectAccessible(page, "geplante Mail");
  } finally {
    await mail.remove();
  }
});

/** The chat's right-click menus: on a message and on a channel in the list. */
test("Die Rechtsklick-Menüs im Chat halten WCAG 2.2 AA ein", async ({ page }) => {
  await login(page);
  const slug = await newChannel(page, ["Max Becker"]);
  const text = unique("Barrierefrei Chat");
  await write(page, text);
  await messageIn(page, text)
    .getByText(text)
    .click({ button: "right", position: { x: 4, y: 8 } });
  await expect(page.getByRole("menu", { name: "Aktionen zur Nachricht" })).toBeVisible();
  await expectAccessible(page, "Rechtsklick auf eine Nachricht");

  await page.keyboard.press("Escape");
  await page
    .getByRole("navigation", { name: "Kanäle" })
    .first()
    .getByRole("link", { name: slug })
    .click({ button: "right" });
  await expect(page.getByRole("menu", { name: slug })).toBeVisible();
  await expectAccessible(page, "Rechtsklick auf einen Kanal");
});

/** The right-click menu of a contact in the list, with the submenu of the groups open. */
test("Das Rechtsklick-Menü eines Kontakts hält WCAG 2.2 AA ein", async ({ page }) => {
  await loginAt(page, "/contacts");
  await page.getByRole("link", { name: /Markus Hoffmann/ }).click({ button: "right" });
  await page
    .getByRole("menu", { name: "Markus Hoffmann" })
    .getByRole("menuitem", { name: "Zu Gruppe hinzufügen" })
    .click();
  await expect(page.getByRole("menu", { name: "Zu Gruppe hinzufügen" })).toBeVisible();
  await expectAccessible(page, "Rechtsklick auf einen Kontakt");
});

/** The right-click menu of a calendar in the sidebar, with its check mark for showing it. */
test("Das Rechtsklick-Menü eines Kalenders hält WCAG 2.2 AA ein", async ({ page }) => {
  await loginAt(page, "/calendar");
  await page.getByText("Mein Kalender", { exact: true }).click({ button: "right" });
  await expect(page.getByRole("menu", { name: "Kalendermenü „Mein Kalender“" })).toBeVisible();
  await expectAccessible(page, "Rechtsklick auf einen Kalender");

  await page.keyboard.press("Escape");
  await page.getByText("Geburtstage", { exact: true }).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Kontakte öffnen" })).toBeVisible();
  await expectAccessible(page, "Rechtsklick auf „Geburtstage“");
});

/** Links für Externe, mit einem angelegten in der Liste. */
test("Die Links für Externe zu einem Kalender halten WCAG 2.2 AA ein", async ({ page }) => {
  const name = unique("Barrierefrei");
  await loginAt(page, "/calendar");
  await page.getByText("Mein Kalender", { exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Link für Externe" }).click();
  const dialog = page.getByRole("dialog", { name: "Link für Externe zu „Mein Kalender“" });
  await dialog.getByLabel("Bezeichnung").fill(name);
  await dialog.getByRole("button", { name: "Link anlegen" }).click();
  const remove = dialog.getByRole("button", { name: `Link löschen: ${name}` });
  await expect(remove).toBeVisible();
  await expectAccessible(page, "Links für Externe");
  await remove.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Link löschen" }).click();
  await expect(remove).toHaveCount(0);
});

/** The right-click menu of an appointment in the list, with the submenu of deleting open. */
test("Das Rechtsklick-Menü eines Termins hält WCAG 2.2 AA ein", async ({ page }) => {
  await login(page);
  // The list holds the weekly team meeting of the test data (dev/seed-pim.ts).
  await page.goto("/calendar?view=agenda");
  await page.getByText("Teambesprechung").first().click({ button: "right" });
  await page
    .getByRole("menu", { name: "Teambesprechung" })
    .getByRole("menuitem", { name: "Löschen" })
    .click();
  await expect(page.getByRole("menu", { name: "Löschen" })).toBeVisible();
  await expectAccessible(page, "Rechtsklick auf einen Termin");
});

/**
 * Ein Menü hinter einem Knopf („Sortieren“, „…“ des Ordners, das Benutzermenü, „Wiedervorlage“ und
 * „…“ der offenen Mail) lässt die Seite für axe, wie sie war.
 */
test("Ein Menü hinter einem Knopf hält WCAG 2.2 AA ein", async ({ page }) => {
  const subject = unique("Barrierefrei Knopf");
  await addMail("jonas", "jonas", subject);
  await login(page);
  await page.getByRole("button", { name: /^Sortierung:/ }).click();
  await expect(page.getByRole("menuitemradio").first()).toBeVisible();
  await expectAccessible(page, "Sortieren");

  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: /^Ordnermenü/ })
    .first()
    .click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectAccessible(page, "Ordnermenü");

  await page.keyboard.press("Escape");
  await page.getByRole("navigation", { name: "Apps" }).getByRole("button", { name: /@/ }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectAccessible(page, "Benutzermenü");

  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: new RegExp(subject) }).click();
  await page.getByRole("button", { name: "Wiedervorlage", exact: true }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectAccessible(page, "Wiedervorlage der offenen Mail");

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Weitere Aktionen" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expectAccessible(page, "„…“ der offenen Mail");
});

/**
 * A question before an action is a dialog of the app (confirm.tsx), here from the "…" menu of a
 * channel: axe with it open, the focus on „Abbrechen“, and after Escape back on the menu's button.
 */
test("Eine Rückfrage hält WCAG 2.2 AA ein", async ({ page }) => {
  await login(page);
  const slug = await newChannel(page, ["Max Becker"]);
  const more = page.getByRole("button", { name: "Mehr zum Kanal" });
  await more.click();
  await page.getByRole("menuitem", { name: "Kanal löschen" }).click();
  const question = page.getByRole("alertdialog", { name: `Kanal „${slug}“ mit allen` });
  await expect(question.getByRole("button", { name: "Abbrechen" })).toBeFocused();
  await expectAccessible(page, "Rückfrage");

  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(more).toBeFocused();
  await expect(page.getByRole("heading", { name: `# ${slug}` })).toBeVisible();
});

/** The right-click menu of a task in the list, with the submenu of the priorities open. */
test("Das Rechtsklick-Menü einer Aufgabe hält WCAG 2.2 AA ein", async ({ page }) => {
  await loginAt(page, "/tasks");
  const name = unique("Barrierefrei Aufgabe");
  await page.getByRole("textbox", { name: "Neue Aufgabe" }).fill(name);
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: new RegExp(name) }).click({ button: "right" });
  await page.getByRole("menu", { name }).getByRole("menuitem", { name: "Priorität" }).click();
  await expect(page.getByRole("menu", { name: "Priorität" })).toBeVisible();
  await expectAccessible(page, "Rechtsklick auf eine Aufgabe");
});
