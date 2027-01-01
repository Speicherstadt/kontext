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
    await form.getByRole("button", { name: "Antwort an" }).click();
    await form.getByRole("combobox", { name: "Antwort an" }).fill(address("info"));
    await page.keyboard.press("Enter");
    await form.getByRole("button", { name: "Cc / Bcc" }).click();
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
});
