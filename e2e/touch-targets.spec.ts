import { expect, type Locator, type Page, test } from "@playwright/test";
import { login } from "./helpers";

/** DESIGN.md, „Tippziele“: Bei Touch trifft man jedes Bedienelement auf mindestens 44 × 44 px. */
const TARGET = 44;

/** Die Mitte und die Größe des gezeichneten Elements. */
const drawn = async (target: Locator) => {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  return { ...box, x: box.x + box.width / 2, y: box.y + box.height / 2, left: box.x, top: box.y };
};

/**
 * Wie weit das Element auf den Finger reagiert, von seiner Mitte aus bis 22 px nach links, rechts,
 * oben und unten abgetastet: 44 × 44, wenn ihm kein Nachbar und kein Rand etwas wegnimmt.
 */
const reach = async (target: Locator) => {
  await target.scrollIntoViewIfNeeded();
  return target.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const [x, y] = [left + width / 2, top + height / 2];
    const hits = (dx: number, dy: number) => {
      const hit = document.elementFromPoint(x + dx, y + dy);
      const label = hit?.closest("label");
      return (
        element.contains(hit) || (label instanceof HTMLLabelElement && label.control === element)
      );
    };
    const steps = Array.from({ length: 22 }, (_, step) => step + 0.5);
    const far = (dx: number, dy: number) => {
      const miss = steps.findIndex((step) => !hits(dx * step, dy * step));
      return miss < 0 ? steps.length : miss;
    };
    return { width: far(-1, 0) + far(1, 0), height: far(0, -1) + far(0, 1) };
  });
};

const expectTarget = async (target: Locator) =>
  expect(await reach(target), String(target)).toEqual({ width: TARGET, height: TARGET });

/** Tippt 5 px neben den gezeichneten Rand, oben links. */
const tapBeside = async (page: Page, target: Locator) => {
  const { left, top } = await drawn(target);
  await page.touchscreen.tap(left - 5, top - 5);
};

const openInbox = async (page: Page) => {
  await login(page);
  await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
};

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((element) => {
        const { overflowX } = getComputedStyle(element);
        const wider = element.scrollWidth - element.clientWidth;
        // Bis zu einer unsichtbaren Fläche über den Rand: Chips scrollen mit Absicht viel weiter.
        return /auto|scroll/.test(overflowX) && wider > 0 && wider <= 12;
      })
      .map((element) => element.className),
  );

test.describe("Tippziele @phone", () => {
  test("kleine Knöpfe im Kopf der Mailliste lassen sich daneben antippen", async ({ page }) => {
    await openInbox(page);
    const sort = page.getByRole("button", { name: /^Sortierung/ });
    await tapBeside(page, sort);
    await expect(page.getByRole("menu")).toBeVisible();
    // Zeilen im Menü sind wirklich so hoch.
    expect((await drawn(page.getByRole("menuitemradio").first())).height).toBe(TARGET);
    expect(await noSidewaysScroll(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();

    const search = page.getByRole("button", { name: "Alles durchsuchen" });
    expect((await drawn(search)).height).toBe(32);
    await tapBeside(page, search);
    await expect(page.getByRole("dialog", { name: "Alles durchsuchen" })).toBeVisible();
  });

  test("Dialog: das X lässt sich daneben antippen, Felder und Knöpfe sind 44 px hoch", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/calendar?event=new&start=2026-10-28T14:00");
    const dialog = page.getByRole("dialog", { name: "Neuer Termin" });
    const fields = [
      dialog.getByLabel("Titel"),
      dialog.getByRole("combobox", { name: "Kalender" }),
      dialog.getByLabel("Datum").first(),
      dialog.getByLabel("Uhrzeit").first(),
      dialog.getByRole("button", { name: "Speichern" }),
      dialog.getByRole("button", { name: "Abbrechen" }),
    ];
    for (const field of fields) expect((await drawn(field)).height, String(field)).toBe(TARGET);
    expect(await noSidewaysScroll(page)).toEqual([]);

    const close = dialog.getByRole("button", { name: "Schließen" });
    expect((await drawn(close)).height).toBe(32);
    await expectTarget(close);
    await tapBeside(page, close);
    await expect(dialog).toBeHidden();
  });

  test("Löschen nimmt dem Nachbarn nichts weg", async ({ page }) => {
    await login(page);
    await page.goto(`${new URL(page.url()).pathname}?folders=true`);
    await page
      .getByRole("button", { name: /^Kategorien bearbeiten/ })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    const field = dialog.getByRole("textbox", { name: /^Name von „In Bearbeitung/ });
    const { left, width, y } = await drawn(field);
    await page.touchscreen.tap(left + width - 2, y);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("In Bearbeitung");
  });

  test("Ordner öffnen sich, auch dicht neben ihrem Menü", async ({ page }) => {
    await login(page);
    await page.goto(`${new URL(page.url()).pathname}?folders=true`);
    const folder = page.getByRole("link", { name: /^Posteingang/ }).first();
    expect((await drawn(folder)).height).toBe(TARGET);
    const menu = page.getByRole("button", { name: "Ordnermenü „Posteingang“" });
    await expectTarget(menu);
    // Der Link endet, wo die Fläche des Menüs anfängt.
    await page.touchscreen.tap((await drawn(menu)).x - 26, (await drawn(folder)).y);
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test.describe("im Kontrastmodus", () => {
    test.use({ contextOptions: { forcedColors: "active" } });
    test("bleibt die Fläche unsichtbar und da", async ({ page }) => {
      await openInbox(page);
      const search = page.getByRole("button", { name: "Alles durchsuchen" });
      const after = await search.evaluate((element) => {
        const { backgroundColor, borderTopWidth, outlineStyle } = getComputedStyle(
          element,
          "::after",
        );
        // Ob Weiß oder Schwarz dahinter steht, entscheidet das Farbschema; die Deckkraft zählt.
        const invisible = backgroundColor.endsWith(", 0)");
        return { invisible, borderTopWidth, outlineStyle };
      });
      expect(after).toEqual({
        invisible: true,
        borderTopWidth: "0px",
        outlineStyle: "none",
      });
      await tapBeside(page, search);
      await expect(page.getByRole("dialog", { name: "Alles durchsuchen" })).toBeVisible();
    });
  });
});

test.describe("Tippziele am Tablet", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true });

  test("gelten auf breitem Bildschirm mit Touch genauso", async ({ page }) => {
    await openInbox(page);
    await tapBeside(page, page.getByRole("button", { name: /^Sortierung/ }));
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    const search = page.getByRole("combobox", { name: "Suchen", exact: true }).locator("xpath=..");
    expect((await drawn(search)).height).toBe(TARGET);
    expect(await noSidewaysScroll(page)).toEqual([]);
  });
});

test("mit der Maus bleiben Knöpfe und Felder, wie sie sind, auch im schmalen Fenster", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await login(page);
    await page.goto("/calendar?event=new&start=2026-10-28T14:00");
    const dialog = page.getByRole("dialog", { name: "Neuer Termin" });
    const close = dialog.getByRole("button", { name: "Schließen" });
    expect((await drawn(dialog.getByLabel("Titel"))).height).toBe(36);
    expect((await drawn(dialog.getByRole("button", { name: "Speichern" }))).height).toBe(36);
    expect((await drawn(close)).height).toBe(32);
    expect(await close.evaluate((element) => getComputedStyle(element, "::after").content)).toBe(
      "none",
    );
  }
});
