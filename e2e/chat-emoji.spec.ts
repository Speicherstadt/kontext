import { expect, test } from "@playwright/test";
import { colleague, messageIn, newChannel, openChannel, write } from "./chat-helpers";
import { login, longPress, unique } from "./helpers";

test.describe("Chat: jedes Emoji, Antworten auch im Kanal", () => {
  test("„Weitere Emojis“ findet ein Emoji auf Deutsch und Englisch", async ({ page }) => {
    const text = unique("Pumpe läuft wieder");
    await login(page);
    await openChannel(page, /allgemein/);
    await write(page, text);
    await messageIn(page, text).hover();
    await messageIn(page, text).getByRole("button", { name: "Reagieren" }).click();
    await page.getByRole("button", { name: "Weitere Emojis" }).click();
    const search = page.getByRole("searchbox", { name: "Emoji suchen" });
    await search.fill("schraub");
    const found = page.getByRole("list", { name: "Gefundene Emojis" });
    await expect(found.getByRole("button", { name: /🔧/ })).toBeVisible();
    await search.fill("wrench");
    await found.getByRole("button", { name: "Mit 🔧 schraubenschlüssel reagieren" }).click();
    await expect(messageIn(page, text).getByRole("button", { name: /^🔧 1/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // A flag from its category, without searching.
    await messageIn(page, text).hover();
    await messageIn(page, text).getByRole("button", { name: "Reagieren" }).first().click();
    await page.getByRole("button", { name: "Weitere Emojis" }).click();
    await page.getByRole("button", { name: "Flaggen" }).click();
    // Beim zweiten Versuch steht sie auch unter „Häufig benutzt“.
    await page
      .getByRole("list", { name: "Flaggen" })
      .getByRole("button", { name: "Mit 🇩🇪 deutschland reagieren" })
      .click();
    await expect(messageIn(page, text).getByRole("button", { name: /^🇩🇪 1/ })).toBeVisible();
  });

  test("ein eben benutztes Emoji steht beim nächsten Mal in der Schnellreihe", async ({
    page,
    browser,
  }) => {
    const text = unique("Fliesen sind da");
    await login(page);
    const slug = await newChannel(page, ["Sandra Klein"]);
    await write(page, text);
    // Sandra reagiert in keinem anderen Test: Ihre Reihe beginnt mit der Vorgabe.
    const sandra = await colleague(browser, "sandra");
    await openChannel(sandra, slug);
    const message = messageIn(sandra, text);
    const row = sandra.getByRole("dialog", { name: "Reagieren" });
    const quick = row.getByRole("button", { name: /^Mit .+ reagieren$/ });
    const open = async () => {
      await message.hover();
      await message.getByRole("button", { name: "Reagieren" }).first().click();
    };
    await open();
    await expect(quick.first()).toHaveText("👍");
    await row.getByRole("button", { name: "Weitere Emojis" }).click();
    await row.getByRole("searchbox").fill("schraubenschlüssel");
    const ranked = sandra.waitForResponse((response) => response.url().endsWith("/chat/emojis"));
    await row.getByRole("button", { name: "Mit 🔧 schraubenschlüssel reagieren" }).click();
    await ranked;

    await open();
    await expect(quick).toHaveText(["👍", "❤️", "😂", "🎉", "👀", "✅", "🔧"]);
    await row.getByRole("button", { name: "Weitere Emojis" }).click();
    await expect(row.getByRole("list", { name: "Häufig benutzt" }).getByRole("button")).toHaveText([
      "🔧",
    ]);
    await sandra.context().close();
  });

  test("Antwort mit „Auch im Kanal zeigen“ steht im Kanal und führt in den Thread", async ({
    page,
    browser,
  }) => {
    const question = unique("Wer holt die Fliesen?");
    const answer = unique("Ich, morgen früh");
    const quiet = unique("Nur im Thread");
    await login(page);
    const slug = await newChannel(page, ["Max Becker"]);
    await write(page, question);

    const max = await colleague(browser, "max");
    await openChannel(max, slug);
    await messageIn(max, question).hover();
    await messageIn(max, question).getByRole("button", { name: "Antworten" }).click();
    const thread = max.getByRole("complementary", { name: "Thread" });
    await thread.getByRole("textbox", { name: "Nachricht" }).fill(quiet);
    await max.keyboard.press("Enter");
    await expect(thread).toContainText(quiet);
    await thread.getByRole("checkbox", { name: "Auch im Kanal zeigen" }).check();
    await thread.getByRole("textbox", { name: "Nachricht" }).fill(answer);
    await max.keyboard.press("Enter");
    await expect(thread).toContainText("Auch im Kanal gezeigt");
    // Ticked for one answer only.
    await expect(thread.getByRole("checkbox", { name: "Auch im Kanal zeigen" })).not.toBeChecked();

    // Jonas: the answer stands in the channel, marked; the quiet one does not.
    const shown = messageIn(page, answer);
    await expect(shown).toBeVisible();
    await expect(shown).toContainText(`Antwort im Thread zu: ${question}`);
    await expect(page.getByRole("list", { name: "Nachrichten" }).first()).not.toContainText(quiet);
    await shown.getByRole("button", { name: /Antwort im Thread zu/ }).click();
    const opened = page.getByRole("complementary", { name: "Thread" });
    await expect(opened).toContainText(quiet);
    await expect(opened).toContainText(answer);
    await max.context().close();
  });

  test("am Handy zeigt „+“ im Blatt jedes Emoji @phone", async ({ page }) => {
    const text = unique("Kran kommt um 9");
    await login(page);
    await openChannel(page, /allgemein/);
    await write(page, text);
    const message = messageIn(page, text);
    await longPress(message);
    const sheet = page.getByRole("dialog", { name: "Aktionen zur Nachricht" });
    await sheet.getByRole("button", { name: "Weitere Emojis" }).click();
    await expect(sheet.getByRole("button", { name: "Text kopieren" })).toBeHidden();
    await sheet.getByRole("searchbox", { name: "Emoji suchen" }).fill("kran");
    await sheet.getByRole("button", { name: /🏗️/ }).click();
    await expect(sheet).toHaveCount(0);
    await expect(message.getByRole("button", { name: /^🏗️ 1/ })).toBeVisible();
  });
});
