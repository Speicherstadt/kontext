import { expect, test } from "@playwright/test";
import { colleague, messageIn, newChannel, openChannel, write } from "./chat-helpers";
import { login, loginAt, longPress, longPressMenu, unique } from "./helpers";

/** At the start of the text: the bar over the message's corner may lie over its middle. */
const rightAtStart = { button: "right", position: { x: 4, y: 8 } } as const;

test.describe("Rechtsklick im Chat", () => {
  test("auf eine Nachricht: dieselben Aktionen wie „…“, im Bearbeiten-Feld das Menü des Browsers", async ({
    page,
  }) => {
    await login(page);
    await newChannel(page, ["Max Becker"]);
    const before = unique("Bleibt stehen");
    await write(page, before);
    const typo = unique("Angebt Rechtsklick");
    await write(page, typo);
    const message = messageIn(page, typo);
    const menu = page.getByRole("menu", { name: "Aktionen zur Nachricht" });

    await message.getByText(typo).click(rightAtStart);
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Im Thread antworten",
      "Text kopieren",
      "Aufgabe daraus machen",
      "Bearbeiten",
      "Löschen",
    ]);
    await menu.getByRole("menuitem", { name: "Bearbeiten" }).click();
    const field = page.getByRole("textbox", { name: "Bearbeiten" });
    // In the field the browser's menu stays (paste, spelling).
    await field.click({ button: "right" });
    await expect(page.getByRole("menu")).toHaveCount(0);
    const fixed = typo.replace("Angebt", "Angebot");
    await field.fill(fixed);
    await field.press("Enter");
    const edited = messageIn(page, fixed);
    await expect(edited).toContainText("(bearbeitet)");

    await edited.getByText(fixed).click(rightAtStart);
    // Deleting asks first, in the app's dialog; the menu is gone by then.
    await menu.getByRole("menuitem", { name: "Löschen" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Löschen", exact: true })
      .click();
    await expect(page.getByRole("list", { name: "Nachrichten" }).first()).toContainText(
      "Nachricht gelöscht",
    );
    // Mit der Nachricht sind ihre Knöpfe weg: Der Fokus steht bei der davor.
    await expect(messageIn(page, before).locator(":focus")).toHaveCount(1);
  });

  test("auf einen Kanal in der Liste: stummschalten und verlassen, der offene Kanal bleibt offen", async ({
    page,
    browser,
  }) => {
    await login(page);
    const slug = await newChannel(page, ["Max Becker"]);
    const max = await colleague(browser, "max");
    await openChannel(max, "allgemein");
    const channels = max.getByRole("navigation", { name: "Kanäle" }).first();
    const row = channels.getByRole("link", { name: slug });
    const menu = max.getByRole("menu", { name: slug });

    await row.click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Stummschalten" }).click();
    await expect(row.getByRole("img", { name: "Stummgeschaltet" })).toBeVisible();

    await row.click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Kanal verlassen" }).click();
    await max
      .getByRole("alertdialog", { name: `Kanal „${slug}“ verlassen?`, exact: true })
      .getByRole("button", { name: "Kanal verlassen", exact: true })
      .click();
    await expect(row).toHaveCount(0);
    // Bei einem Nachbarn in der Liste, nicht am Anfang der Seite.
    await expect(channels.locator("a:focus")).toHaveCount(1);
    // Max was in #allgemein, not in the channel he left: that stays open.
    await expect(max.getByRole("heading", { name: "# allgemein" })).toBeVisible();
  });
});

test.describe("Chat am Handy @phone", () => {
  // Auf einer Nachricht öffnet der lange Druck ihre Aktionen (chat-threads.spec.ts); auf einem
  // Kanal in der Liste bleibt er beim System.
  test("der lange Druck auf einen Kanal öffnet kein eigenes Menü @phone", async ({ page }) => {
    await loginAt(page, "/chat");
    const channel = page
      .getByRole("navigation", { name: "Kanäle" })
      .first()
      .getByRole("link", { name: "allgemein" });
    await expect(channel).toBeVisible();
    expect(await longPressMenu(channel)).toBe(false);
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("nach dem Löschen steht der Fokus bei der Nachricht davor, dann in der Kanalliste @phone", async ({
    page,
  }) => {
    await login(page);
    const slug = await newChannel(page, ["Max Becker"]);
    const before = unique("Bleibt stehen");
    await write(page, before);
    const typo = unique("Angebt");
    await write(page, typo);
    await longPress(messageIn(page, typo));
    await page
      .getByRole("dialog", { name: "Aktionen zur Nachricht" })
      .getByRole("button", { name: "Löschen" })
      .click();
    const question = page.getByRole("alertdialog");
    await question.getByRole("button", { name: "Löschen", exact: true }).click();
    await expect(messageIn(page, typo)).toHaveCount(0);
    await expect(messageIn(page, before).locator(":focus")).toHaveCount(1);

    await page.getByRole("button", { name: "Mehr zum Kanal" }).click();
    await page.getByRole("menuitem", { name: "Kanal löschen" }).click();
    await question.getByRole("button", { name: "Kanal löschen", exact: true }).click();
    const channels = page.getByRole("navigation", { name: "Kanäle" });
    await expect(channels.getByRole("link", { name: slug })).toHaveCount(0);
    await expect(channels.locator("a:focus")).toHaveCount(1);
  });

  test("auch nach einem App-Wechsel steht der Fokus nach dem Löschen in der Kanalliste @phone", async ({
    page,
  }) => {
    await login(page);
    const slug = await newChannel(page, []);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Mehr zum Kanal" }).focus();
    await page.keyboard.press("0");
    await expect(page).toHaveURL(/\/start$/);
    await page.keyboard.press("5");
    await expect(page.getByRole("heading", { name: `# ${slug}` })).toBeVisible();
    await page.getByRole("button", { name: "Mehr zum Kanal" }).click();
    await page.getByRole("menuitem", { name: "Kanal löschen" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Kanal löschen", exact: true })
      .click();
    const channels = page.getByRole("navigation", { name: "Kanäle" });
    await expect(channels.getByRole("link", { name: slug })).toHaveCount(0);
    await expect(channels.locator("a:focus")).toHaveCount(1);
    await expect(page).toHaveURL(/\/chat$/);
  });
});
