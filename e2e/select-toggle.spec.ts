import { expect, type Locator, type Page, test } from "@playwright/test";
import { loginAt } from "./helpers";

/**
 * Ein zweiter Druck auf eine offene Auswahl schließt sie. Bei Touch ging sie bis Radix Select 2.4
 * gleich wieder auf: Der Druck schloss die Liste, und der Klick danach traf den Knopf, den sie bis
 * dahin abgeschirmt hatte. Mit `force`, denn über einer offenen Liste bekommt nicht der Knopf den
 * Druck, sondern die Seite; Playwright wartete sonst, bis er ihn bekäme.
 */
type Press = (target: Locator, x: number, y: number) => Promise<void>;

const PLACES = [
  ["Namen", (width: number) => width * 0.15],
  ["Pfeil", (width: number) => width - 18],
] as const;

const expectSecondPressCloses = async (page: Page, press: Press) => {
  await loginAt(page, "/calendar?event=new");
  // Solange die Liste offen ist, versteckt Radix den Rest der Seite vor Screenreadern.
  const calendar = page.getByRole("combobox", { name: "Kalender", includeHidden: true });
  const list = page.getByRole("listbox");
  for (const [place, across] of PLACES) {
    await test.step(`auf den ${place}`, async () => {
      const { width, height } = (await calendar.boundingBox())!;
      const pressHere = () => press(calendar, across(width), height / 2);
      await pressHere();
      await expect(list).toBeVisible();

      await pressHere();
      await expect(list).toHaveCount(0);
      // Der Klick nach dem Druck darf sie nicht wieder öffnen.
      await page.waitForTimeout(300);
      await expect(list).toHaveCount(0);
    });
  }
};

test.describe("Auswahl: zweiter Druck schließt", () => {
  test("ein zweiter Klick schließt den Kalender im neuen Termin", async ({ page }) => {
    await expectSecondPressCloses(page, (target, x, y) =>
      target.click({ force: true, position: { x, y } }),
    );
  });

  test("ein zweiter Tipp schließt den Kalender im neuen Termin @phone", async ({ page }) => {
    await expectSecondPressCloses(page, (target, x, y) =>
      target.tap({ force: true, position: { x, y } }),
    );
  });
});
