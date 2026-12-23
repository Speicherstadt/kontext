import { expect, test } from "@playwright/test";
import { login } from "./helpers";

/** Fensterbreiten vom Tablet hochkant bis zum üblichen Notebook. */
const WIDTHS = [768, 900, 1024, 1200, 1280, 1440];

test("„Senden“ bleibt beim Schreiben in jeder Fensterbreite zu sehen, neben „Verwerfen“", async ({
  page,
}) => {
  await login(page);
  await page.goto("/compose");
  const form = page.getByRole("form", { name: "Neue Mail" });
  const allInView = async () => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      for (const name of ["Verwerfen", "Datei anhängen", "Senden", "Später senden"]) {
        await expect(
          form.getByRole("button", { name, exact: true }),
          `${name} bei ${width} px`,
        ).toBeInViewport({ ratio: 1 });
      }
      // In einer Zeile: „Senden“ rutscht nicht unter die übrigen Knöpfe.
      const top = async (name: string) =>
        (await form.getByRole("button", { name, exact: true }).boundingBox())?.y;
      expect(await top("Senden"), `Zeile bei ${width} px`).toBe(await top("Verwerfen"));
    }
  };
  await allInView();

  // Wo es eng ist, stehen die Schalter im Menü; mit der Erinnerung kommt ein breites Feld dazu.
  await page.setViewportSize({ width: 1024, height: 800 });
  await form.getByRole("button", { name: "Weitere Aktionen" }).click();
  await page.getByRole("menuitemcheckbox", { name: /Erinnern/ }).click();
  await page.keyboard.press("Escape");
  await allInView();
});
