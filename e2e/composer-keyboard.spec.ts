import { expect, type Page, test } from "@playwright/test";
import { address, login, loginAt, removeMails, unique } from "./helpers";
import { deliverMail } from "./protocols";

// With the keyboard open Android makes the page shorter (interactive-widget=resizes-content);
// the frame around the text has to shrink with it instead of running over the send button.
test.describe("Neue Mail mit Tastatur am Handy @phone", () => {
  test("der Text bleibt über der Leiste mit Senden @phone", async ({ page }) => {
    await loginAt(page, "/compose");
    const form = page.getByRole("form", { name: "Neue Mail" });
    const text = form.getByRole("textbox", { name: "Ihre Nachricht …" });
    await text.click();
    await page.keyboard.type("Zeile\n".repeat(30));
    const size = page.viewportSize();
    if (size) await page.setViewportSize({ width: size.width, height: 420 });
    const send = form.getByRole("button", { name: "Senden", exact: true });
    await expect(send).toBeVisible();
    // Der Text scrollt im Rahmen mit den Adressen und wird an dessen Rand abgeschnitten.
    const frame = form.locator("div", { has: page.locator(".editor-content") }).last();
    await expect(frame).toHaveCSS("overflow-y", "auto");
    const frameBox = await frame.boundingBox();
    const sendBox = await send.boundingBox();
    expect(frameBox && sendBox && frameBox.y + frameBox.height <= sendBox.y).toBe(true);
  });
});

/**
 * Was vom iPhone 15 Pro unter der Statusleiste und über der Tastatur bleibt (#849): 852 Punkte hoch,
 * davon verdecken Tastatur und Eingabezeile rund 386, und oben hält die installierte App 99 frei.
 */
const ABOVE_KEYBOARD = { width: 393, height: 367 };

test.describe("Antworten mit Tastatur am Handy @phone", () => {
  const reply = async (page: Page, subject: string) => {
    await deliverMail({
      from: "ben@kunde.test",
      fromName: "Ben Kurz",
      to: address("jonas"),
      subject,
      body: Array.from({ length: 30 }, (_, index) => `Zeile ${index + 1}`).join("\n\n"),
    });
    await login(page);
    await page.setViewportSize({ width: 393, height: 753 });
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await page.getByRole("link", { name: /Antworten an Ben/ }).click();
    const form = page.getByRole("form", { name: "Neue Mail" });
    await form.getByRole("button", { name: "Cc / Bcc" }).click();
    await form.getByRole("button", { name: "Antwort an" }).click();
    await form.getByRole("combobox", { name: "Antwort an" }).fill(address("info"));
    await page.keyboard.press("Enter");
    return { form, text: form.getByRole("textbox", { name: "Ihre Nachricht …" }) };
  };
  /** Wie viel vom Text zwischen Formatierung und Senden zu sehen ist. */
  const shownText = (page: Page) =>
    page.locator(".editor-content").evaluate((element) => {
      const text = element.getBoundingClientRect();
      const form = element.closest("form")!;
      const tools = form.querySelector("[role=toolbar]")!.getBoundingClientRect();
      const send = form.querySelector("button[type=submit]")!.getBoundingClientRect();
      return Math.min(text.bottom, send.top) - Math.max(text.top, tools.bottom);
    });

  test("man sieht, was man schreibt, und kommt zurück zu den Adressen @phone", async ({ page }) => {
    const subject = unique("Heizung Rückruf");
    try {
      const { form, text } = await reply(page, subject);
      await text.click({ position: { x: 40, y: 20 } });
      await page.setViewportSize(ABOVE_KEYBOARD);
      // Mindestens fünf Zeilen.
      await expect.poll(() => shownText(page)).toBeGreaterThan(120);
      const send = form.getByRole("button", { name: "Senden", exact: true });
      await expect(send).toBeInViewport({ ratio: 1 });

      for (let line = 1; line <= 12; line++) {
        await page.keyboard.type(`Absatz ${line}`);
        await page.keyboard.press("Enter");
      }
      await page.keyboard.type("Ende");
      const last = text.getByText("Ende", { exact: true });
      await expect(last).toBeInViewport({ ratio: 1 });
      expect((await last.boundingBox())!.y).toBeLessThan((await send.boundingBox())!.y - 20);

      await form.getByRole("combobox", { name: "An", exact: true }).scrollIntoViewIfNeeded();
      await expect(form.getByRole("combobox", { name: "An", exact: true })).toBeInViewport();
      await expect(send).toBeInViewport({ ratio: 1 });
      // Aus einem Feld oben zurück in den Text: Er bekommt den Platz wieder.
      await form.getByLabel("Betreff").click();
      await text.focus();
      await expect.poll(() => shownText(page)).toBeGreaterThan(120);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("Leiste und Anhang bleiben stehen, die Schreibmarke nie dahinter @phone", async ({
    page,
  }) => {
    const subject = unique("Heizung Angebot");
    try {
      const { form, text } = await reply(page, subject);
      // Ohne Tastatur, unter einem langen Zitat: Man sieht, dass die Datei dranhängt.
      await form
        .locator("input[type=file][multiple]")
        .last()
        .setInputFiles({
          name: "angebot.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("Angebot"),
        });
      const file = form.getByText("angebot.txt", { exact: true });
      await expect(file).toBeInViewport({ ratio: 1 });

      await text.click({ position: { x: 40, y: 20 } });
      await page.setViewportSize(ABOVE_KEYBOARD);
      await expect.poll(() => shownText(page)).toBeGreaterThan(120);
      await expect(file).toBeInViewport({ ratio: 1 });
      await page.keyboard.type("Guten Tag");

      const frame = form.locator("div", { has: page.locator(".editor-content") }).last();
      const scrollTo = (top: number) => frame.evaluate((box, y) => box.scrollTo(0, y), top);
      const scrolled = () => frame.evaluate((box) => Math.round(box.scrollTop));
      const bar = form.getByRole("toolbar");
      await scrollTo(700);
      const [barBox, frameBox] = [(await bar.boundingBox())!, (await frame.boundingBox())!];
      expect(Math.abs(barBox.y - frameBox.y)).toBeLessThan(2);
      expect(barBox.height).toBeLessThan(52);

      // Ein Menü ohne Auswahl schließen verschiebt den Text nicht.
      const before = await scrolled();
      await bar.getByRole("button", { name: "Schriftgröße" }).click();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(bar.getByRole("button", { name: "Schriftgröße" })).toBeFocused();
      expect(await scrolled()).toBe(before);

      // Weiter unten etwas ändern holt die Ansicht zurück, und zwar unter die Leiste.
      await text.evaluate((element) => element.focus({ preventScroll: true }));
      await scrollTo(700);
      await page.keyboard.press("ControlOrMeta+z");
      await expect.poll(scrolled).toBeLessThan(600);
      const caret = () =>
        page.evaluate(() => {
          const { focusNode } = getSelection()!;
          const element = focusNode instanceof Element ? focusNode : focusNode!.parentElement!;
          return element.getBoundingClientRect().top;
        });
      await expect.poll(caret).toBeGreaterThanOrEqual(barBox.y + barBox.height);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("ohne Tastatur bleiben die Empfänger stehen, auch am kleinen Handy @phone", async ({
    page,
  }) => {
    const subject = unique("Heizung Termin");
    try {
      const { form, text } = await reply(page, subject);
      // iPhone SE, installierte App ohne die freigehaltene Statusleiste.
      await page.setViewportSize({ width: 375, height: 607 });
      await text.focus();
      await page.keyboard.type("Guten Tag");
      await expect(form.getByText("Von", { exact: true })).toBeInViewport({ ratio: 1 });
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("quer gedreht kommt man zurück zu den Adressen @phone", async ({ page }) => {
    const subject = unique("Heizung Drehen");
    try {
      const { form, text } = await reply(page, subject);
      await text.click({ position: { x: 40, y: 20 } });
      await page.setViewportSize(ABOVE_KEYBOARD);
      const sender = form.getByText("Von", { exact: true });
      await expect(sender).not.toBeInViewport();
      // Quer ist es breiter als `md` und gilt als Desktop.
      await page.setViewportSize({ width: 852, height: 393 });
      await form.getByRole("toolbar").hover();
      await page.mouse.wheel(0, -1000);
      await expect(sender).toBeInViewport({ ratio: 1 });
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });
});

test("am Desktop bleiben die Adressen auch im niedrigen Fenster stehen", async ({ page }) => {
  await loginAt(page, "/mail?compose=new");
  const form = page.getByRole("form", { name: "Neue Mail" });
  await form.getByRole("button", { name: "Antwort an" }).click();
  await form.getByRole("button", { name: "Cc / Bcc" }).click();
  await form.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
  const sender = form.getByText("Von", { exact: true });
  const top = (await sender.boundingBox())!.y;
  await page.setViewportSize({ width: 1440, height: 480 });
  await page.keyboard.type("Hallo");
  expect((await sender.boundingBox())!.y).toBe(top);
});

test("am Desktop kommt man mit vielen Anhängen zurück zu den Adressen", async ({ page }) => {
  await loginAt(page, "/mail?compose=new");
  const form = page.getByRole("form", { name: "Neue Mail" });
  await form.getByRole("button", { name: "Antwort an" }).click();
  await form.getByRole("button", { name: "Cc / Bcc" }).click();
  await form
    .locator("input[type=file][multiple]")
    .last()
    .setInputFiles(
      Array.from({ length: 20 }, (_, index) => ({
        name: `messprotokoll-heizung-${index + 1}.txt`,
        mimeType: "text/plain",
        buffer: Buffer.from(`Messung ${index + 1}`),
      })),
    );
  await expect(form.getByText("messprotokoll-heizung-20.txt", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 600 });
  await form.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
  for (let line = 1; line <= 12; line++) {
    await page.keyboard.type(`Absatz ${line}`);
    await page.keyboard.press("Enter");
  }
  await form.getByRole("toolbar").hover();
  await page.mouse.wheel(0, -1000);
  await expect(form.getByText("Von", { exact: true })).toBeInViewport({ ratio: 1 });
});
