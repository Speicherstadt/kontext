import { expect, type Page, test } from "@playwright/test";
import { messageIn, newChannel } from "./chat-helpers";
import { login, showKeyboard, unique } from "./helpers";
import { giveKey, PASSPHRASE } from "./pgp-key";

/** Types the text and selects all of it, which brings up the formatting bar. */
const selectText = async (page: Page, text: string) => {
  const field = page.getByRole("textbox", { name: "Nachricht" }).last();
  await field.fill(text);
  await field.press("Control+a");
  const bar = page.getByRole("toolbar", { name: "Formatierung" });
  await expect(bar).toBeVisible();
  return { field, bar };
};

test.describe("Chat: Formatierung", () => {
  test("markierter Text bekommt Fett und Liste, die Nachricht zeigt <strong> und <li>", async ({
    page,
  }) => {
    await login(page);
    await newChannel(page, ["Max Becker"]);
    const field = page.getByRole("textbox", { name: "Nachricht" }).last();

    // The bar is there while text is selected, and gone without a selection.
    const word = unique("wichtig");
    const { bar } = await selectText(page, word);
    await field.press("ArrowRight");
    await expect(bar).toBeHidden();

    await field.press("Control+a");
    const bold = bar.getByRole("button", { name: "Fett" });
    await expect(bold).toHaveAttribute("aria-pressed", "false");
    await bold.click();
    await expect(field).toHaveValue(`**${word}**`);
    // The selection stays on the words, so the same button takes it off again.
    await expect(bold).toHaveAttribute("aria-pressed", "true");
    await bold.click();
    await expect(field).toHaveValue(word);
    await bold.click();
    await page.keyboard.press("Enter");
    await expect(messageIn(page, word).locator("strong")).toHaveText(word);
    await expect(messageIn(page, word)).not.toContainText("**");
    // The channel list summary shows the words, without the marks.
    const channelId = new URL(page.url()).searchParams.get("channel");
    await expect
      .poll(async () => {
        const data = (await (await page.request.get("/api/chat/channels")).json()) as {
          channels: { id: string; last: { text: string } | null }[];
        };
        return data.channels.find((channel) => channel.id === channelId)?.last?.text ?? "";
      })
      .toBe(word);

    const first = unique("Rohr DN 50");
    const second = unique("Muffe");
    const { bar: listBar } = await selectText(page, `${first}\n${second}`);
    await listBar.getByRole("button", { name: "Liste" }).click();
    await expect(field).toHaveValue(`- ${first}\n- ${second}`);
    await page.keyboard.press("Enter");
    const list = messageIn(page, first).locator("ul > li");
    await expect(list).toHaveText([first, second]);
  });

  test("Strg+B und Strg+I formatieren die Auswahl, Link über ein Feld statt Eingabeaufforderung", async ({
    page,
  }) => {
    await login(page);
    await newChannel(page, ["Max Becker"]);
    const word = unique("Angebot");
    const { field, bar } = await selectText(page, word);
    await field.press("Control+b");
    await expect(field).toHaveValue(`**${word}**`);
    await field.press("Control+i");
    await expect(field).toHaveValue(`**_${word}_**`);

    await field.fill(word);
    await field.press("Control+a");
    await bar.getByRole("button", { name: "Link" }).click();
    const dialog = page.getByRole("dialog", { name: "Link einfügen" });
    await dialog.getByLabel("Internetadresse").fill("javascript:alert(1)");
    await dialog.getByRole("button", { name: "Link einfügen" }).click();
    await expect(dialog.getByRole("alert")).toContainText("http-, https- oder mailto");
    await dialog.getByLabel("Internetadresse").fill("https://example.test/angebot");
    await dialog.getByRole("button", { name: "Link einfügen" }).click();
    await expect(field).toHaveValue(`[${word}](https://example.test/angebot)`);
    // The focus is back in the field, with the label still selected.
    await expect(field).toBeFocused();
    await page.keyboard.press("Enter");
    const link = messageIn(page, word).getByRole("link", { name: word });
    await expect(link).toHaveAttribute("href", "https://example.test/angebot");
    await expect(link).toHaveAttribute("title", "https://example.test/angebot");
    await expect(link).toHaveAttribute("rel", "noreferrer noopener");
  });

  test("eine Nachricht von vor der Formatierung behält ihr Aussehen", async ({ page }) => {
    await login(page);
    await newChannel(page, ["Max Becker"]);
    const id = new URL(page.url()).searchParams.get("channel");
    expect(id).toBeTruthy();
    const text = unique("alt **bleibt** _so_");
    // Sent without a format mark, as every message from before was.
    const sent = await page.request.post(`/api/chat/channels/${id}/messages`, { data: { text } });
    expect(sent.ok()).toBe(true);
    await page.reload();
    await expect(messageIn(page, "bleibt")).toContainText(text);
    await expect(messageIn(page, "bleibt").locator("strong, em")).toHaveCount(0);
  });
});

test.describe("Chat: Formatierung am Handy @phone", () => {
  test("die Leiste liegt über dem Eingabefeld, im sichtbaren Bereich über der Tastatur", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "virtualKeyboard", {
        value: Object.assign(new EventTarget(), { overlaysContent: false }),
      }),
    );
    await login(page);
    await page
      .getByRole("navigation", { name: "Apps" })
      .getByRole("link", { name: /^Chat/ })
      .click();
    await page
      .getByRole("navigation", { name: "Kanäle" })
      .getByRole("link", { name: /allgemein/ })
      .click();
    const field = page.getByRole("textbox", { name: "Nachricht" });
    await field.focus();
    const visibleBottom = await showKeyboard(page, 330);
    const word = unique("Frist");
    const { bar } = await selectText(page, word);
    await expect
      .poll(async () => {
        const box = (await bar.boundingBox())!;
        const fieldBox = (await field.boundingBox())!;
        return (
          box.y >= 0 &&
          box.y + box.height <= fieldBox.y &&
          fieldBox.y + fieldBox.height <= visibleBottom
        );
      })
      .toBe(true);
    // Big enough for a finger.
    const button = (await bar.getByRole("button", { name: "Fett" }).boundingBox())!;
    expect(button.width).toBeGreaterThanOrEqual(44);
    await bar.getByRole("button", { name: "Fett" }).click();
    await expect(field).toHaveValue(`**${word}**`);
    await page.keyboard.press("Enter");
    await expect(messageIn(page, word).locator("strong")).toHaveText(word);
  });
});

test.describe("Chat: Formatierung in einer vertraulichen Unterhaltung", () => {
  test("die Formatierung kommt nach dem Entschlüsseln an, auf dem Server steht nur Chiffre", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    await login(page, "anna");
    await giveKey(page, "anna");
    const max = await (await browser.newContext()).newPage();
    await login(max, "max");
    await giveKey(max, "max");

    await page.getByRole("link", { name: /^Chat/ }).first().click();
    await page.getByRole("button", { name: "Neue Nachricht" }).click();
    const dialog = page.getByRole("dialog", { name: "Neue Nachricht" });
    await dialog.getByText("Max Becker").click();
    await dialog.getByLabel(/Vertraulich – Ende-zu-Ende verschlüsselt/).check();
    await dialog.getByRole("button", { name: "Chat beginnen" }).click();
    await page.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await page.getByRole("button", { name: "Entsperren" }).click();

    const word = unique("Gehaltsrunde");
    const { bar } = await selectText(page, word);
    await bar.getByRole("button", { name: "Fett" }).click();
    await page.keyboard.press("Enter");
    await expect(messageIn(page, word).locator("strong")).toHaveText(word);

    // The server holds cipher text, and no format mark beside it.
    const channels = (await (await page.request.get("/api/chat/channels")).json()) as {
      channels: { id: string; confidential: boolean }[];
    };
    const channel = channels.channels.find((candidate) => candidate.confidential)!;
    await expect
      .poll(async () => {
        const stored = (await (
          await page.request.get(`/api/chat/channels/${channel.id}/messages`)
        ).json()) as { messages: { text: string; format?: string | null; call: unknown }[] };
        const last = stored.messages.find((message) => !message.call);
        return `${last?.text.slice(0, 27)}|${last?.format ?? "none"}`;
      })
      .toBe("-----BEGIN PGP MESSAGE-----|none");

    await max.getByRole("link", { name: /^Chat/ }).first().click();
    await max
      .getByRole("navigation", { name: "Direktnachrichten" })
      .first()
      .getByRole("link", { name: /Anna Weber/ })
      .filter({ has: max.getByRole("img", { name: "Vertraulich" }) })
      .click();
    await max.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await max.getByRole("button", { name: "Entsperren" }).click();
    await expect(messageIn(max, word).locator("strong")).toHaveText(word);
    await max.context().close();
  });
});
