import { expect, type Locator, type Page, test } from "@playwright/test";
import { address, externalHintOn, login, unique } from "./helpers";
import { deliverMail } from "./protocols";

/** Die Marken neben dem Absender (src/components/ui/mark.tsx): Erklärung und Platz. */
const EXPLANATION = "Bisher keine Mails mit dieser Adresse";

/** Von außen, mit langem Namen: „Extern“ und „Erster Kontakt“ stehen zusammen da. */
const fromNewSender = async (page: Page, user: string) => {
  await externalHintOn(page);
  const subject = unique("Anfrage Dachsanierung");
  await deliverMail({
    from: `verwaltung-${Date.now().toString(36)}@hausverwaltung.example.test`,
    fromName: "Hausverwaltungsgesellschaft Mittelbaden Sonnenschein und Partner mbH",
    to: address(user),
    subject,
    body: "Guten Tag, wir hätten gern ein Angebot.",
  });
  await login(page, user);
  return page
    .getByRole("list", { name: "Posteingang" })
    .getByRole("link")
    .filter({ hasText: subject });
};

const header = (page: Page) => page.locator("main li[aria-current='true'] header");
const firstContact = (scope: Page | Locator) =>
  scope.getByRole("button", { name: "Erster Kontakt", exact: true });
const explained = (page: Page) => page.getByRole("dialog", { name: "Erster Kontakt" });

/** Ganz zu sehen: weder ragt es aus `frame` noch ist es leer. */
const isWholeIn = async (mark: Locator, frame: Locator) => {
  await expect
    .poll(async () => {
      const [inner, outer] = [await mark.boundingBox(), await frame.boundingBox()];
      if (!inner || !outer || inner.width === 0) return false;
      return inner.x >= outer.x && inner.x + inner.width <= outer.x + outer.width;
    })
    .toBe(true);
};

test.describe("Marken neben dem Absender", () => {
  test("erklären sich mit Maus und Tastatur", async ({ page }) => {
    const line = await fromNewSender(page, "max");
    await line.getByText("Erster Kontakt", { exact: true }).hover();
    await expect(page.getByRole("tooltip")).toHaveText(EXPLANATION);

    await line.click();
    const mark = firstContact(header(page));
    await mark.hover();
    await expect(page.getByRole("tooltip")).toHaveText(EXPLANATION);
    await mark.press("Enter");
    await expect(explained(page)).toHaveText(EXPLANATION);
    await page.keyboard.press("Escape");
    await expect(explained(page)).toHaveCount(0);
    await expect(mark).toBeFocused();
  });

  test.describe("auf schmalem Handy", () => {
    test.use({ viewport: { width: 360, height: 780 } });

    test("bleiben ganz und erklären sich beim Antippen @phone", async ({ page }) => {
      const line = await fromNewSender(page, "max");
      const label = line.getByText("Erster Kontakt", { exact: true });
      await expect(label).toBeVisible();
      await isWholeIn(label.locator(".."), line);

      await line.tap();
      const mark = firstContact(header(page));
      await isWholeIn(mark, header(page));
      await isWholeIn(
        header(page).getByRole("button", { name: "Extern", exact: true }),
        header(page),
      );
      // Übereinander umbrochen: Jede Marke hat ihre eigene Tippfläche.
      await header(page).getByRole("button", { name: "Extern", exact: true }).tap();
      await expect(page.getByRole("dialog", { name: "Extern" })).toHaveText(
        "Von außerhalb der Firma",
      );
      await page.touchscreen.tap(180, 740);
      await expect(page.getByRole("dialog", { name: "Extern" })).toHaveCount(0);
      await mark.tap();
      await expect(explained(page)).toHaveText(EXPLANATION);
      await isWholeIn(explained(page), page.locator("body"));
      // Daneben getippt schließt es nur; die Mail bleibt offen.
      await page.touchscreen.tap(180, 740);
      await expect(explained(page)).toHaveCount(0);
      await expect(mark).toBeVisible();
    });
  });
});
