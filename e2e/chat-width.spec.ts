/**
 * Weder eine Zeichenkette ohne Umbruchstelle noch mehrere Dateien machen das Gespräch breiter als das
 * Fenster: Der Anfang der Nachrichten, „Zurück“ oder „Senden“ lägen sonst außerhalb (#779).
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { messageIn, newChannel, write } from "./chat-helpers";
import { login, longPress, unique } from "./helpers";

const TOKEN = "eyJhbGciOiJIUzI1NiJ9_".repeat(7);
const WORDS = {
  link: `https://portal.example/plan?token=${TOKEN}`,
  file: `${"Aufmass_Bad_Obergeschoss_".repeat(4)}final.pdf`,
  formatted: `**https://portal.example/plan?token=${TOKEN}**`,
};

const inWindow = async (area: Locator) => {
  const box = (await area.boundingBox())!;
  const width = await area.evaluate(() => window.innerWidth);
  return box.x >= 0 && Math.round(box.x + box.width) <= width;
};

/** Ein neuer Kanal mit allen Wörtern; `first` ist eine kurze Nachricht davor, für den Thread. */
const fillChannel = async (page: Page) => {
  await login(page);
  const slug = await newChannel(page, ["Max Becker"]);
  const first = unique("Unterlagen");
  await write(page, first);
  for (const [name, word] of Object.entries(WORDS)) {
    await write(page, `${name}: ${word}`);
    await expect(messageIn(page, `${name}: `)).toBeVisible();
  }
  return { slug, first };
};

const staysInWindow = async (page: Page, slug: string, widths: number[]) => {
  const conversation = page.getByRole("region", { name: slug });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() => inWindow(conversation), { message: `Gespräch bei ${width}` })
      .toBe(true);
    for (const name of Object.keys(WORDS))
      await expect
        .poll(() => inWindow(messageIn(page, `${name}: `)), { message: `${name} bei ${width}` })
        .toBe(true);
  }
};

test("Langes ohne Umbruchstelle bleibt am Handy im Gespräch und im Thread im Bild @phone", async ({
  page,
}) => {
  const { slug, first } = await fillChannel(page);
  await staysInWindow(page, slug, [320, 390]);
  await expect(page.getByRole("button", { name: "Zurück zu den Chats" })).toBeInViewport();

  await longPress(messageIn(page, first));
  await page.getByRole("button", { name: "Im Thread antworten" }).click();
  const thread = page.getByRole("complementary", { name: "Thread" });
  const word = unique("Nachtrag");
  await thread.getByRole("textbox", { name: "Nachricht" }).fill(`${word} ${WORDS.link}`);
  await thread.getByRole("button", { name: "Senden" }).click();
  const answer = thread.locator("[data-message]").filter({ hasText: word }).last();
  await expect(answer).toBeVisible();
  await expect.poll(() => inWindow(thread)).toBe(true);
  await expect.poll(() => inWindow(answer)).toBe(true);
  await expect(thread.getByRole("button", { name: "Zurück zum Gespräch" })).toBeInViewport();
});

test("Langes ohne Umbruchstelle schiebt das Gespräch nicht über die Kanalliste", async ({
  page,
}) => {
  const { slug } = await fillChannel(page);
  await staysInWindow(page, slug, [768]);
  const list = (await page.getByRole("navigation", { name: "Kanäle" }).first().boundingBox())!;
  const conversation = (await page.getByRole("region", { name: slug }).boundingBox())!;
  expect(Math.round(conversation.x)).toBeGreaterThanOrEqual(Math.round(list.x + list.width));
});

test("Mehrere Dateien am Eingabefeld machen das Gespräch am Handy nicht breiter @phone", async ({
  page,
}) => {
  await login(page);
  const slug = await newChannel(page, ["Max Becker"]);
  const files = ["Grundriss.pdf", "Angebot.pdf", "Aufmass.pdf"].map((name) => ({
    name,
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  }));
  await page.locator('input[type="file"][multiple]').setInputFiles(files);
  const tray = page.getByRole("region", { name: "Angehängt" });
  await expect(tray.getByRole("listitem")).toHaveCount(files.length);
  await expect.poll(() => inWindow(page.getByRole("region", { name: slug }))).toBe(true);
  await expect(page.getByRole("button", { name: "Senden" })).toBeInViewport({ ratio: 1 });
});
