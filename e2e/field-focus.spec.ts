import { expect, type Locator, type Page, test } from "@playwright/test";
import { openChannel } from "./chat-helpers";
import { login, loginAt } from "./helpers";
import { atRest } from "./motion";

/**
 * Eingabefelder zeigen den Fokus mit demselben Ring wie Buttons und Links (DESIGN.md, „Barrierefreiheit
 * und Bewegung“): 2 px solid `--fg`, 2 px Abstand, genau einmal je Feld. Gemessen wird am berechneten
 * Stil, nicht an einer Klasse: Welches Element den Ring trägt (das Feld selbst oder sein Rahmen),
 * ist egal, solange es genau eines ist.
 */

type Ring = { style: string; width: string; offset: string; color: string };

/** Every element from the field up to the page that draws an outline right now. */
const outlines = (field: Locator): Promise<Ring[]> =>
  field.evaluate((element) => {
    const found: Ring[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0) {
        found.push({
          style: style.outlineStyle,
          width: style.outlineWidth,
          offset: style.outlineOffset,
          color: style.outlineColor,
        });
      }
    }
    return found;
  });

/** `--fg` as the browser computes a colour, in the theme the page shows now. */
const foreground = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--fg)";
    document.body.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  });

/**
 * Reached with the keyboard, so the ring would show even for a control that only shows it after
 * Tab. A field that closes when it loses the focus (the board's) is focused without the round trip.
 */
const focusByKeyboard = async (page: Page, field: Locator, roundTrip = true) => {
  await field.focus();
  if (roundTrip) {
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
  }
  await expect(field).toBeFocused();
};

const expectRing = async (page: Page, field: Locator) => {
  expect(await field.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
  // With forced colours the browser paints the ring in a system colour of its own choosing.
  const forced = await page.evaluate(() => matchMedia("(forced-colors: active)").matches);
  const color = forced ? expect.any(String) : await foreground(page);
  // Polled: a control with `transition-colors` (the ghost buttons) fades the ring's colour in from
  // its text colour. Soft: one run names every field that lacks the ring, not only the first.
  await expect
    .configure({ soft: true })
    .poll(() => outlines(field))
    .toEqual([{ style: "solid", width: "2px", offset: "2px", color }]);
};

/** The darkest brightness (0–255) in a strip of the screen, read through a canvas in the page. */
const darkest = async (
  page: Page,
  strip: { x: number; y: number; width: number; height: number },
) => {
  const png = await page.screenshot({ clip: strip });
  return page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let min = 255;
    for (let i = 0; i < data.length; i += 4) {
      min = Math.min(min, (data[i]! + data[i + 1]! + data[i + 2]!) / 3);
    }
    return min;
  }, png.toString("base64"));
};

/**
 * The ring lies 2 to 4 px outside the field. A strip across that band holds its dark pixels (also
 * when the field sits on a fraction of a pixel and the ring's edges blur); where something clips
 * the ring, the strip shows only the page.
 */
const expectRingNotClipped = async (page: Page, field: Locator) => {
  await atRest(page);
  const box = (await field.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const strips = {
    oben: { x, y: Math.floor(box.y) - 5, width: 1, height: 4 },
    unten: { x, y: Math.ceil(box.y + box.height) + 1, width: 1, height: 4 },
    links: { x: Math.floor(box.x) - 5, y, width: 4, height: 1 },
    rechts: { x: Math.ceil(box.x + box.width) + 1, y, width: 4, height: 1 },
  };
  for (const [side, strip] of Object.entries(strips)) {
    // Dark ring on the light page; a clipped edge shows the page's own colour.
    expect.soft(await darkest(page, strip), `Ring ${side}`).toBeLessThan(64);
  }
};

const expectRingOn = async (page: Page, field: Locator) => {
  await focusByKeyboard(page, field);
  await expectRing(page, field);
};

/**
 * With `forced-colors` (contrast themes on Windows) the browser drops `box-shadow` and keeps `outline`
 * in a system colour; a ring from Tailwind's `ring-*` would vanish there (#472).
 */
const checkFields = async (page: Page, theme: "light" | "dark", forcedColors = false) => {
  await page.emulateMedia({ colorScheme: theme, forcedColors: forcedColors ? "active" : "none" });
  await login(page);

  await test.step("Aufgaben: Suche, Schnelleingabe", async () => {
    await page.goto("/tasks");
    await expectRingOn(page, page.getByRole("searchbox", { name: "Aufgaben suchen" }));
    await expectRingOn(page, page.getByRole("textbox", { name: "Neue Aufgabe" }));
  });

  await test.step("Board: Eingabe in der Spalte", async () => {
    const me = await page.evaluate(
      async () =>
        (await (await fetch("/jmap/session")).json()).primaryAccounts[
          "urn:ietf:params:jmap:mail"
        ] as string,
    );
    await page.goto(`/tasks?board=${me}&mode=board`);
    const column = page.getByRole("region", { name: "Offen" });
    await column.getByRole("button", { name: "Aufgabe in „Offen“" }).click();
    const field = column.getByRole("textbox", { name: "Aufgabe in „Offen“" });
    await focusByKeyboard(page, field, false);
    await expectRing(page, field);
    // The column scrolls sideways and so clips; the ring is only checked on the light page, where
    // a clipped edge is the bright page colour (with forced colours the ring's colour is the browser's).
    if (theme === "light" && !forcedColors) await expectRingNotClipped(page, field);
    await page.keyboard.press("Escape");
  });

  await test.step("Chat: Namenssuche im Dialog", async () => {
    await page.goto("/chat");
    await page.getByRole("button", { name: "Neue Nachricht" }).first().click();
    await expectRingOn(
      page,
      page.getByRole("dialog").getByRole("textbox", { name: "Name suchen" }),
    );
    await page.keyboard.press("Escape");
  });

  await test.step("Chat: Nachrichtenfeld", async () => {
    // Beside the field the phone has a pill, the desktop a frame around field and tools.
    await openChannel(page, /allgemein/);
    await expectRingOn(page, page.getByRole("textbox", { name: "Nachricht", exact: true }));
    // A button in the frame has its own ring; the frame must not draw a second one. On the phone
    // the tools sit in a menu, so only the desktop has this button.
    if ((page.viewportSize()?.width ?? 0) >= 768) {
      await expectRingOn(page, page.getByRole("button", { name: "Foto oder Datei anhängen" }));
    }
  });

  await test.step("Termin-Dialog: Input, Textarea, Select und Teilnehmerfeld", async () => {
    await page.goto("/calendar");
    await page
      .getByRole("link", { name: "Neuer Termin", exact: true })
      .or(page.getByRole("button", { name: "Neuer Termin", exact: true }))
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await expectRingOn(page, dialog.getByLabel("Titel"));
    await expectRingOn(page, dialog.getByLabel(/^Anzeigen als/));
    await expectRingOn(page, dialog.getByRole("textbox", { name: "Notizen" }));
    const guests = dialog.getByRole("combobox", { name: "Teilnehmer" });
    await expectRingOn(page, guests);
    // A chip's remove button has its own ring; the frame must not draw a second one.
    await guests.fill("anna@weber-haustechnik.test");
    await page.keyboard.press("Enter");
    await expectRingOn(
      page,
      dialog.getByRole("button", { name: /^anna@weber-haustechnik\.test entfernen/ }),
    );
  });
};

/**
 * The dialog scrolls, so it clips what lies outside its edge, and the browser scrolls a focused field
 * into view only when part of it is hidden: a field a few px inside the edge would show only part of
 * its ring (`scroll-py-2` in dialog.tsx). Text areas are left out: one taller than the sheet is not
 * wholly in view anyway, on main as well.
 */
const checkRingInDialog = async (page: Page) => {
  await loginAt(page, "/calendar");
  await page
    .getByRole("link", { name: "Neuer Termin", exact: true })
    .or(page.getByRole("button", { name: "Neuer Termin", exact: true }))
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Titel")).toBeVisible();
  await atRest(page);
  for (let step = 0; step < 40; step++) {
    await page.keyboard.press("Tab");
    const room = await page.evaluate(() => {
      const field = document.activeElement!;
      const sheet = field.closest("[role=dialog]");
      if (!sheet) return null;
      if (!field.matches("input, [role=combobox]")) return {};
      const box = field.getBoundingClientRect();
      const edge = sheet.getBoundingClientRect();
      // Die Aktionen am Fuß stehen über dem Inhalt: Ein Feld darunter wäre verdeckt.
      const actions = sheet.querySelector("[data-dialog-actions]")?.getBoundingClientRect();
      const ring = 4;
      return {
        name: field.getAttribute("aria-label") ?? field.id ?? field.tagName,
        above: box.top - ring - edge.top,
        below: (actions?.top ?? edge.bottom) - (box.bottom + ring),
      };
    });
    if (!room) break;
    if (room.name === undefined) continue;
    // A pixel of tolerance for the sheet's own border.
    expect.soft(room.above, `Ring oben bei ${room.name}`).toBeGreaterThanOrEqual(-1);
    expect.soft(room.below, `Ring unten bei ${room.name}`).toBeGreaterThanOrEqual(-1);
  }
};

test("Der Ring der Felder im Termin-Dialog liegt ganz im Dialog", async ({ page }) => {
  await checkRingInDialog(page);
});

test("Der Ring der Felder im Termin-Dialog liegt ganz im Sheet @phone", async ({ page }) => {
  await checkRingInDialog(page);
});

for (const theme of ["light", "dark"] as const) {
  test(`Eingabefelder zeigen den Fokusring (${theme})`, async ({ page }) => {
    test.setTimeout(90_000);
    await checkFields(page, theme);
  });

  test(`Eingabefelder zeigen den Fokusring am Handy (${theme}) @phone`, async ({ page }) => {
    test.setTimeout(90_000);
    await checkFields(page, theme);
  });
}

test("Eingabefelder zeigen den Fokusring mit forced-colors", async ({ page }) => {
  test.setTimeout(90_000);
  await checkFields(page, "light", true);
});

test("Eingabefelder zeigen den Fokusring mit forced-colors am Handy @phone", async ({ page }) => {
  test.setTimeout(90_000);
  await checkFields(page, "light", true);
});
