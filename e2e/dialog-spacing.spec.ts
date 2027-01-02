/**
 * Der Abstand unter den Knöpfen eines Dialogs ist so groß wie der an den Seiten (#885): `safe-bottom`
 * für den Home-Balken des iPhones setzte ihn überall auf 8 px herab.
 */
import { expect, type Page, test } from "@playwright/test";
import { login, loginAt, personalAccountId } from "./helpers";
import { newFolderButton, startNewFolder } from "./sidebar";

/** Wie weit der letzte Knopf von der unteren und der rechten Kante des Dialogs entfernt ist. */
const expectSpace = async (page: Page, action: string, below = 21) => {
  const dialog = page.getByRole("dialog");
  const button = dialog.getByRole("button", { name: action, exact: true });
  await expect
    .poll(async () => {
      const [outer, inner] = [await dialog.boundingBox(), await button.boundingBox()];
      if (!outer || !inner) return undefined;
      const right = outer.x + outer.width - inner.x - inner.width;
      const bottom = outer.y + outer.height - inner.y - inner.height;
      return { right: Math.round(right), bottom: Math.round(bottom) };
    })
    // 20 px Innenabstand und 1 px Rahmen (src/components/ui/dialog.tsx).
    .toEqual({ right: 21, bottom: below });
};

test("lässt unter den Knöpfen so viel Platz wie daneben", async ({ page }) => {
  await login(page);
  await startNewFolder(page, "jonas");
  await expectSpace(page, "Ordner anlegen");
});

test("lässt ihn auch am Handy, wo der Dialog unten anliegt @phone", async ({ page }) => {
  await loginAt(page, `/mail/${await personalAccountId("jonas")}/inbox?folders=true`);
  await newFolderButton(page, "jonas").tap();
  await expectSpace(page, "Ordner anlegen");
  // Mit dem Home-Balken eines iPhones (34 px) liegen sie darüber.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  await expectSpace(page, "Ordner anlegen", 35);
});
