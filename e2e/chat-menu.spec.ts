import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { colleague, messageIn, newChannel, openChannel, write } from "./chat-helpers";
import { login, loginAt, longPress, longPressMenu, unique } from "./helpers";

/** Am Textanfang, wo früher die Leiste lag und den Klick abfing. */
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
      "", // "+", weitere Emojis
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

  test("die Leiste steht neben der Nachricht, das Menü reagiert, „+“ zeigt jedes Emoji", async ({
    page,
  }) => {
    await login(page);
    await newChannel(page, ["Max Becker"]);
    const text = unique("Rohr liegt im Lager");
    await write(page, text);
    const message = messageIn(page, text);
    await message.hover();
    const more = message.getByRole("button", { name: "Aktionen zur Nachricht" });
    const bubble = (await message.getByText(text).boundingBox())!;
    const button = (await more.boundingBox())!;
    expect(button.x + button.width).toBeLessThanOrEqual(bubble.x);

    await more.click();
    const menu = page.getByRole("menu", { name: "Aktionen zur Nachricht" });
    await menu.getByRole("menuitemcheckbox", { name: "Mit 👍 daumen hoch reagieren" }).click();
    await expect(message.getByRole("button", { name: /^👍 1/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await message.getByText(text).click(rightAtStart);
    await expect(
      menu.getByRole("menuitemcheckbox", { name: "Mit 👍 daumen hoch reagieren" }),
    ).toBeChecked();
    await menu.getByRole("menuitem", { name: "Weitere Emojis" }).click();
    const all = page.getByRole("dialog", { name: "Reagieren" });
    await expect(all.getByRole("searchbox")).toBeFocused();
    await all.getByRole("searchbox").fill("schraubenschlüssel");
    await all.getByRole("button", { name: "Mit 🔧 schraubenschlüssel reagieren" }).click();
    await expect(message.getByRole("button", { name: /^🔧 1/ })).toBeVisible();
  });

  test("im schmalen Fenster bleiben Reagieren und „…“ neben der Nachricht, „+“ geht trotzdem", async ({
    page,
  }) => {
    await login(page);
    await newChannel(page, ["Max Becker"]);
    const text = unique(
      "Langer Text über das Rohr, das im Lager liegt und morgen auf die Baustelle muss",
    );
    await write(page, text);
    await page.setViewportSize({ width: 800, height: 900 });
    const message = messageIn(page, text);
    await message.hover();
    await expect(message.getByRole("button", { name: "Reagieren" })).toBeVisible();
    await expect(message.getByRole("button", { name: "Antworten", exact: true })).toBeHidden();
    const more = message.getByRole("button", { name: "Aktionen zur Nachricht" });
    await more.click();
    await page.getByRole("menuitem", { name: "Weitere Emojis" }).click();
    await expect(page.getByRole("dialog", { name: "Reagieren" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
  });

  test("Reagieren klappt beim Überfahren auf: ein Klick, und der Entwurf behält den Fokus", async ({
    page,
  }) => {
    await login(page);
    await newChannel(page, ["Max Becker"]);
    const text = unique("Estrich ist trocken");
    await write(page, text);
    const field = page.getByRole("textbox", { name: "Nachricht" });
    await field.fill("Ich fange morgen");
    const message = messageIn(page, text);
    const react = message.getByRole("button", { name: "Reagieren" });
    const quick = page.getByRole("dialog", { name: "Reagieren" });

    // Next to the bubble, closer than the others.
    await message.hover();
    const right = async (name: string) => {
      const box = (await message.getByRole("button", { name, exact: true }).boundingBox())!;
      return box.x + box.width;
    };
    expect(await right("Reagieren")).toBeGreaterThan(await right("Antworten"));

    await react.hover();
    await expect(quick).toBeVisible();
    await expect(field).toBeFocused();
    await field.hover();
    await expect(quick).toHaveCount(0);

    // While it is only passing, a click beside it works at once.
    await react.hover();
    await expect(quick).toBeVisible();
    await message.getByRole("button", { name: "Antworten", exact: true }).click();
    const thread = page.getByRole("complementary", { name: "Thread" });
    await expect(thread).toBeVisible();
    await thread.getByRole("button", { name: "Schließen" }).click();

    // A click on the button keeps it open, wherever the mouse goes.
    await message.hover();
    await react.hover();
    await expect(quick).toBeVisible();
    await react.click();
    await field.hover();
    await page.waitForTimeout(600);
    await expect(quick).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(quick).toHaveCount(0);

    await message.hover();
    await react.hover();
    await quick.getByRole("button", { name: "Mit 🎉 party reagieren" }).click();
    await expect(message.getByRole("button", { name: /^🎉 1/ })).toBeVisible();
    await expect(quick).toHaveCount(0);
  });

  test("auf ein Bild: öffnen, kopieren, speichern; der Rahmen ist so breit wie das Bild", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await login(page);
    await newChannel(page, ["Max Becker"]);
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1600;
      canvas.height = 900;
      canvas.getContext("2d")?.fillRect(0, 0, 1600, 900);
      return canvas.toDataURL("image/png").split(",")[1]!;
    });
    await page.locator('input[type="file"][multiple]').setInputFiles({
      name: "bildschirm.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
    const tray = page.getByRole("region", { name: "Angehängt" });
    await expect(tray.getByRole("img", { name: "bildschirm.png" })).toBeVisible();
    await expect(tray.getByRole("status")).toHaveCount(0);
    const composer = page.getByRole("textbox", { name: "Nachricht" });
    await composer.fill("So sieht es aus");
    await composer.press("Enter");

    const message = page
      .locator('[data-message]:not([data-message^="pending-"])')
      .filter({ has: page.getByRole("button", { name: "Foto bildschirm.png groß zeigen" }) });
    const photo = message.locator("button img");
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
    const gap = await photo.evaluate(
      (img) => img.parentElement!.clientWidth - img.getBoundingClientRect().width,
    );
    expect(gap).toBeLessThanOrEqual(1);

    const menu = page.getByRole("menu", { name: "Aktionen zum Bild bildschirm.png" });
    await photo.click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Bild kopieren" }).click();
    await expect(page.getByText("Bild kopiert")).toBeVisible();
    // Das ganze Bild, nicht die Vorschau, die in der Nachricht steht.
    const copiedWidth = await page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      return (await createImageBitmap(await item!.getType("image/png"))).width;
    });
    expect(copiedWidth).toBe(1600);

    await photo.click({ button: "right" });
    const download = page.waitForEvent("download");
    await menu.getByRole("menuitem", { name: "Bild speichern" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("bildschirm.png");
    // Die Breite steht im Kopf der PNG-Datei (IHDR).
    expect((await readFile(await file.path())).readUInt32BE(16)).toBe(1600);

    await photo.click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Bild öffnen" }).click();
    await expect(page.getByRole("dialog", { name: "bildschirm.png" })).toBeVisible();
    await page.keyboard.press("Escape");

    // Beim Bearbeiten behält das Bild sein Menü, ohne die Aktionen der Nachricht.
    await message.getByText("So sieht es aus").click(rightAtStart);
    await page.getByRole("menuitem", { name: "Bearbeiten" }).click();
    await expect(page.getByRole("textbox", { name: "Bearbeiten" })).toBeVisible();
    await photo.click({ button: "right" });
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Bild öffnen",
      "Bild kopieren",
      "Bild speichern",
    ]);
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
